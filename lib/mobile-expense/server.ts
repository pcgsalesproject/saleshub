import type postgres from "postgres";
import sql from "@/lib/db";
import { getAllowedMenus, getCurrentUserEmail } from "@/lib/menu-access";
import { getCurrentRole } from "@/lib/roles";
import { normalizePhone } from "./phone";

type Queryable = postgres.ISql;

export const BUCKET = "mobile-invoices";
export const MAX_PDF_BYTES = 25 * 1024 * 1024;

/** Read access: Admin, or a Viewer who was granted the Expense Monitor menu. */
export async function requireExpenseViewer(): Promise<string> {
  const role = await getCurrentRole();
  if (role !== "admin") {
    const menus = await getAllowedMenus(role);
    if (!menus.includes("expense_monitor")) throw new Error("คุณไม่มีสิทธิ์เข้าถึง Expense Monitor");
  }
  return (await getCurrentUserEmail()) ?? "unknown";
}

/** Write access: Admin only. Returns the actor's e-mail for audit columns. */
export async function requireExpenseAdmin(): Promise<string> {
  if ((await getCurrentRole()) !== "admin") throw new Error("คุณไม่มีสิทธิ์ดำเนินการนี้");
  return (await getCurrentUserEmail()) ?? "unknown";
}

export async function audit(
  q: Queryable, entity: string, entityId: number | null, action: string, actor: string, detail: unknown = {},
): Promise<void> {
  await q`INSERT INTO mobile_audit_log (entity, entity_id, action, actor, detail)
          VALUES (${entity}, ${entityId}, ${action}, ${actor}, ${q.json(detail as never)})`;
}

/** Allowance in force for a billing month: the latest policy row that started on or before it. */
export async function getAllowanceCents(q: Queryable, year: number, month: number): Promise<number> {
  const [row] = await q<{ cents: string }[]>`
    SELECT (allowance_amount * 100)::bigint::text AS cents FROM mobile_allowance_policy
    WHERE effective_from <= make_date(${year}, ${month}, 1)
    ORDER BY effective_from DESC LIMIT 1`;
  if (!row) throw new Error("ยังไม่มีการกำหนดวงเงินสำหรับงวดนี้");
  return Number(row.cents);
}

export interface OwnerMatch {
  status: "matched" | "needs_review" | "unmatched";
  employeePk: number | null;
  assetId: number | null;
  employeeCode: string | null;
  employeeName: string | null;
  departmentId: number | null;
  departmentName: string | null;
  source: string | null;
  note: string | null;
}

const EMPTY_MATCH: OwnerMatch = {
  status: "unmatched", employeePk: null, assetId: null, employeeCode: null, employeeName: null,
  departmentId: null, departmentName: null, source: null, note: null,
};

interface AssignmentRow {
  phone: string; employee_pk: number; asset_id: number | null; from: string; to: string | null;
  confidence: string; source: string; code: string; name: string;
}

/** Department an employee belonged to on `date`, from the transfer history (never today's department by default). */
export async function departmentsAt(q: Queryable, employeePks: number[], date: string) {
  const result = new Map<number, { id: number | null; name: string | null }>();
  if (employeePks.length === 0) return result;
  const rows = await q<{ pk: number; dept_id: number | null; dept_name: string | null }[]>`
    SELECT e.id AS pk, x.dept_id, d.name AS dept_name
    FROM employees e
    CROSS JOIN LATERAL (
      SELECT CASE
        WHEN EXISTS (SELECT 1 FROM employee_change_history h
                     WHERE h.employee_id = e.id AND h.change_type = 'department_transfer' AND h.effective_date <= ${date}::date)
          THEN (SELECT NULLIF(h.new_value->>'id', '')::int FROM employee_change_history h
                WHERE h.employee_id = e.id AND h.change_type = 'department_transfer' AND h.effective_date <= ${date}::date
                ORDER BY h.effective_date DESC, h.id DESC LIMIT 1)
        WHEN EXISTS (SELECT 1 FROM employee_change_history h
                     WHERE h.employee_id = e.id AND h.change_type = 'department_transfer' AND h.effective_date > ${date}::date)
          THEN (SELECT NULLIF(h.old_value->>'id', '')::int FROM employee_change_history h
                WHERE h.employee_id = e.id AND h.change_type = 'department_transfer' AND h.effective_date > ${date}::date
                ORDER BY h.effective_date ASC, h.id ASC LIMIT 1)
        ELSE e.department_id END AS dept_id
    ) x
    LEFT JOIN departments d ON d.id = x.dept_id
    WHERE e.id = ANY(${q.array(employeePks)}::int[])`;
  for (const r of rows) result.set(r.pk, { id: r.dept_id, name: r.dept_name });
  return result;
}

/**
 * Resolves who held each phone during the billing cycle. Only a single, high-confidence assignment that
 * covers the whole cycle is matched automatically; anything else is flagged, never guessed.
 */
export async function resolveOwners(
  q: Queryable, phones: string[], cycleStart: string, cycleEnd: string,
): Promise<Map<string, OwnerMatch>> {
  const out = new Map<string, OwnerMatch>();
  if (phones.length === 0) return out;

  const assignments = await q<AssignmentRow[]>`
    SELECT a.phone_normalized AS phone, a.employee_pk, a.asset_id, a.effective_from::text AS "from",
           a.effective_to::text AS "to", a.confidence, a.source, e.employee_id AS code,
           trim(concat_ws(' ', e.first_name, e.last_name)) AS name
    FROM mobile_phone_assignments a JOIN employees e ON e.id = a.employee_pk
    WHERE a.phone_normalized = ANY(${q.array(phones)})
      AND a.effective_from <= ${cycleEnd}::date
      AND (a.effective_to IS NULL OR a.effective_to >= ${cycleStart}::date)
    ORDER BY a.effective_from`;
  // Phones in employees / assets are free text: "082-790-3064", "+66 82 790 3064", "827903064" (leading zero lost),
  // or several numbers in one field ("082-790-3064 / 089-111-2222"). Normalise each number the same way as the invoice.
  const current = await q<{ pk: number; code: string; name: string; p: string; resigned: string | null }[]>`
    SELECT e.id AS pk, e.employee_id AS code, trim(concat_ws(' ', e.first_name, e.last_name)) AS name, np.p,
           e.resigned_at::text AS resigned
    FROM employees e
    CROSS JOIN LATERAL (
      SELECT CASE WHEN s.d ~ '^66[0-9]{9}$' THEN '0' || substr(s.d, 3)
                  WHEN s.d ~ '^[689][0-9]{8}$' THEN '0' || s.d ELSE s.d END AS p
      FROM (SELECT regexp_replace(part, '[^0-9]', '', 'g') AS d FROM regexp_split_to_table(e.phone, '[/,;' || chr(10) || ']+') AS part) s
    ) np
    WHERE e.phone IS NOT NULL AND np.p = ANY(${q.array(phones)})`;
  const assets = await q<{ id: number; p: string }[]>`
    SELECT a.id, np.p
    FROM assets a
    CROSS JOIN LATERAL (
      SELECT CASE WHEN s.d ~ '^66[0-9]{9}$' THEN '0' || substr(s.d, 3)
                  WHEN s.d ~ '^[689][0-9]{8}$' THEN '0' || s.d ELSE s.d END AS p
      FROM (SELECT regexp_replace(part, '[^0-9]', '', 'g') AS d FROM regexp_split_to_table(a.phone_number, '[/,;' || chr(10) || ']+') AS part) s
    ) np
    WHERE a.phone_number IS NOT NULL AND np.p = ANY(${q.array(phones)})`;

  const byPhone = <T extends { phone?: string; p?: string }>(rows: T[], phone: string) =>
    rows.filter((r) => (r.phone ?? r.p) === phone);

  // Phone changes after the cycle began: if a number was reassigned since, today's holder may not be the billed one.
  const changes = await q<{ old_phone: string | null; new_phone: string | null }[]>`
    SELECT old_value->>'name' AS old_phone, new_value->>'name' AS new_phone
    FROM employee_change_history
    WHERE change_type = 'phone_change' AND effective_date > ${cycleStart}::date`;
  const changedLater = new Set<string>();
  for (const c of changes) {
    for (const v of [c.old_phone, c.new_phone]) {
      for (const part of String(v ?? "").split(/[\/,;\n]+/)) {
        const n = normalizePhone(part);
        if (n) changedLater.add(n);
      }
    }
  }

  const matchedPks: number[] = [];
  const setMatched = (phone: string, m: Partial<OwnerMatch> & { employeePk: number }) => {
    out.set(phone, { ...EMPTY_MATCH, status: "matched", ...m });
    matchedPks.push(m.employeePk);
  };
  for (const phone of phones) {
    const rows = byPhone(assignments, phone);
    const cur = byPhone(current, phone);
    const asset = byPhone(assets, phone);
    const assetId = asset[0]?.id ?? null;

    // 1) employees.phone is the source of truth for who holds a number.
    if (cur.length === 1) {
      const e = cur[0];
      const others = rows.filter((r) => r.employee_pk !== e.pk);
      const resignedBefore = e.resigned !== null && e.resigned < cycleStart;
      const reasons: string[] = [];
      if (changedLater.has(phone)) reasons.push("เบอร์นี้มีการเปลี่ยนแปลงในประวัติหลังเริ่มรอบบิล");
      if (others.length > 0) reasons.push(`ประวัติการถือเบอร์ระบุผู้อื่น: ${others.map((r) => `${r.name}`).join(", ")}`);
      if (resignedBefore) reasons.push(`พนักงานลาออกก่อนเริ่มรอบบิล (${e.resigned})`);
      if (reasons.length === 0) {
        setMatched(phone, { employeePk: e.pk, assetId, employeeCode: e.code, employeeName: e.name, source: "employees_phone" });
      } else {
        out.set(phone, { ...EMPTY_MATCH, status: "needs_review", source: "employees_phone", assetId,
          note: `${e.name} ถือเบอร์นี้ในข้อมูลพนักงาน แต่ ${reasons.join("; ")} กรุณายืนยัน` });
      }
      continue;
    }
    if (cur.length > 1) {
      out.set(phone, { ...EMPTY_MATCH, status: "needs_review", source: "employees_phone", assetId,
        note: `มีพนักงานหลายคนใช้เบอร์นี้ในข้อมูลพนักงาน: ${cur.map((c) => `${c.name}`).join(", ")}` });
      continue;
    }

    // 2) Not in employees.phone: fall back to the dated asset-assignment history.
    const cover = rows.filter((r) => r.from <= cycleStart && (r.to === null || r.to >= cycleEnd));
    if (rows.length === 1 && cover.length === 1 && cover[0].confidence === "high") {
      const r = cover[0];
      setMatched(phone, { employeePk: r.employee_pk, assetId: r.asset_id, employeeCode: r.code, employeeName: r.name, source: r.source });
      continue;
    }
    if (rows.length > 0) {
      const desc = rows.map((r) => `${r.name} (${r.from} ถึง ${r.to ?? "ปัจจุบัน"})`).join("; ");
      out.set(phone, { ...EMPTY_MATCH, status: "needs_review", source: "assignment_history", assetId,
        note: rows.length > 1 || cover.length === 0
          ? `ไม่พบในข้อมูลพนักงาน ประวัติการถือเบอร์เปลี่ยนหรือไม่ครอบคลุมทั้งรอบบิล: ${desc}`
          : `ไม่พบในข้อมูลพนักงาน ประวัติความน่าเชื่อถือต่ำ: ${desc}` });
      continue;
    }
    out.set(phone, { ...EMPTY_MATCH, assetId,
      note: asset.length > 0 ? "ไม่พบในข้อมูลพนักงาน พบเบอร์ในทรัพย์สินแต่ไม่มีผู้ถือครอง" : "ไม่พบเบอร์นี้ในข้อมูลพนักงานและทรัพย์สิน" });
  }

  const depts = await departmentsAt(q, [...new Set(matchedPks)], cycleEnd);
  for (const m of out.values()) {
    if (m.status === "matched" && m.employeePk !== null) {
      const d = depts.get(m.employeePk);
      m.departmentId = d?.id ?? null;
      m.departmentName = d?.name ?? null;
    }
  }
  return out;
}

/** Cycle that ends on the invoice's cut-off date and starts the day after the previous month's cut-off. */
export function cycleFromCutoff(cutoff: string): { start: string; end: string } {
  const [y, m, d] = cutoff.split("-").map(Number);
  const daysInPrev = new Date(Date.UTC(y, m - 1, 0)).getUTCDate();
  const prev = new Date(Date.UTC(y, m - 2, Math.min(d, daysInPrev)));
  prev.setUTCDate(prev.getUTCDate() + 1);
  return { start: prev.toISOString().slice(0, 10), end: cutoff };
}

/** Default True cycle: the 10th of the previous month to the 9th of the billing month. */
export function defaultCycle(year: number, month: number): { start: string; end: string } {
  const prevYear = month === 1 ? year - 1 : year;
  const prevMonth = month === 1 ? 12 : month - 1;
  const p = (n: number) => String(n).padStart(2, "0");
  return { start: `${prevYear}-${p(prevMonth)}-10`, end: `${year}-${p(month)}-09` };
}

export { sql };
