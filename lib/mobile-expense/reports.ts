import sql from "@/lib/db";
import { MONTHS_TH } from "./format";
import { formatPhone } from "./phone";
import { COLLECTION_LABEL, getExpenseRecords, readFilters, type ExpenseFilters } from "./queries";
import { requireExpenseViewer } from "./server";

export const REPORTS = [
  { key: "monthly", title: "Monthly Expense", description: "ค่าใช้จ่ายและยอดเกินวงเงินรายเดือน" },
  { key: "over_budget", title: "Over Budget", description: "เบอร์ที่เกินวงเงิน" },
  { key: "employee_collection", title: "Employee Collection", description: "สรุปการเรียกเก็บรายพนักงาน" },
  { key: "outstanding", title: "Outstanding Collection", description: "รายการที่ยังค้างชำระ" },
  { key: "channel", title: "Channel Expense", description: "ค่าใช้จ่ายและยอดเกินวงเงินรายช่องทาง" },
  { key: "department", title: "Department Expense", description: "ค่าใช้จ่ายและยอดเกินวงเงินรายภาค" },
] as const;
export type ReportKey = (typeof REPORTS)[number]["key"] | "records";

export interface Column { key: string; label: string; numeric?: boolean }
export interface ReportTable {
  title: string;
  columns: Column[];
  rows: Record<string, string | number | null>[];
}

const periodCols = (f: ExpenseFilters) => sql`
  ${f.year ? sql`AND x.billing_year = ${f.year}` : sql``}
  ${f.month ? sql`AND x.billing_month = ${f.month}` : sql``}
  ${f.department ? sql`AND x.department_id_snapshot = ${f.department}` : sql``}
  ${f.match ? sql`AND x.match_status = ${f.match}` : sql``}
    ${f.channel ? sql`AND x.channel_snapshot = ${f.channel}` : sql``}`;

export function isReportKey(v: string): v is ReportKey {
  return v === "records" || REPORTS.some((r) => r.key === v);
}

export async function getReport(key: ReportKey, f: ExpenseFilters): Promise<ReportTable> {
  await requireExpenseViewer();

  if (key === "records" || key === "over_budget") {
    const { rows } = await getExpenseRecords(key === "over_budget" ? { ...f, overBudget: true } : f, { all: true });
    return {
      title: key === "records" ? "Expense Records" : "Over Budget",
      columns: [
        { key: "phone", label: "เบอร์โทรศัพท์" }, { key: "name", label: "ชื่อ" },
        { key: "department", label: "ภาค" }, { key: "channel", label: "ช่องทาง" }, { key: "period", label: "รอบบิล" }, { key: "amount", label: "ค่าใช้จ่าย (ก่อน VAT)", numeric: true },
        { key: "allowance", label: "วงเงิน", numeric: true }, { key: "excess", label: "ส่วนเกิน", numeric: true },
        { key: "status", label: "สถานะ" },
      ],
      rows: rows.map((r) => ({
        phone: formatPhone(r.phone), name: r.employee_name, department: r.department, channel: r.channel,
        period: `${String(r.billing_month).padStart(2, "0")}/${r.billing_year}`, amount: r.amount, allowance: r.allowance, excess: r.excess,
        status: r.match_status !== "matched" ? (r.match_status === "needs_review" ? "Needs Review" : "Unmatched")
          : r.collection_status ? COLLECTION_LABEL[r.collection_status] : "ไม่เกินวงเงิน",
      })),
    };
  }

  const base = sql`
    FROM mobile_expenses x JOIN mobile_invoices i ON i.id = x.invoice_id AND i.status = 'imported'
    LEFT JOIN mobile_expense_collections c ON c.expense_id = x.id
    LEFT JOIN mobile_collection_summary_v v ON v.collection_id = c.id
    WHERE true ${periodCols(f)}`;

  if (key === "monthly") {
    const rows = await sql<{ y: number; m: number; phones: number; amount: string; allowance: string; excess: string; over: number; due: string; collected: string; outstanding: string }[]>`
      SELECT x.billing_year AS y, x.billing_month AS m, COUNT(*)::int AS phones, SUM(x.amount)::text AS amount,
             MAX(x.allowance)::text AS allowance, SUM(x.excess)::text AS excess, COUNT(*) FILTER (WHERE x.excess > 0)::int AS over,
             COALESCE(SUM(c.amount_due) FILTER (WHERE c.status <> 'waived'), 0)::text AS due,
             COALESCE(SUM(v.amount_collected) FILTER (WHERE c.status <> 'waived'), 0)::text AS collected,
             COALESCE(SUM(v.outstanding) FILTER (WHERE c.status <> 'waived'), 0)::text AS outstanding
      ${base} GROUP BY 1, 2 ORDER BY 1 DESC, 2 DESC`;
    return {
      title: "Monthly Expense",
      columns: [
        { key: "period", label: "รอบบิล" }, { key: "phones", label: "จำนวนเบอร์", numeric: true }, { key: "amount", label: "ค่าใช้จ่ายรวม (ก่อน VAT)", numeric: true },
        { key: "allowance", label: "วงเงินต่อเบอร์", numeric: true }, { key: "over", label: "เบอร์ที่เกิน", numeric: true }, { key: "excess", label: "ยอดเกินรวม", numeric: true },
        { key: "collected", label: "เก็บแล้ว", numeric: true }, { key: "outstanding", label: "ค้างชำระ", numeric: true },
      ],
      rows: rows.map((r) => ({ period: `${MONTHS_TH[r.m]} ${r.y}`, phones: r.phones, amount: r.amount, allowance: r.allowance, over: r.over, excess: r.excess, collected: r.collected, outstanding: r.outstanding })),
    };
  }

  if (key === "channel") {
    const rows = await sql<{ channel: string | null; phones: number; amount: string; excess: string; over: number; collected: string; outstanding: string }[]>`
      SELECT COALESCE(x.channel_snapshot, 'ไม่ระบุช่องทาง') AS channel, COUNT(*)::int AS phones, SUM(x.amount)::text AS amount,
             SUM(x.excess)::text AS excess, COUNT(*) FILTER (WHERE x.excess > 0)::int AS over,
             COALESCE(SUM(v.amount_collected) FILTER (WHERE c.status <> 'waived'), 0)::text AS collected,
             COALESCE(SUM(v.outstanding) FILTER (WHERE c.status <> 'waived'), 0)::text AS outstanding
      ${base} GROUP BY 1 ORDER BY SUM(x.amount) DESC`;
    return {
      title: "Channel Expense",
      columns: [
        { key: "channel", label: "ช่องทาง" }, { key: "phones", label: "จำนวนรายการ", numeric: true }, { key: "amount", label: "ค่าใช้จ่ายรวม (ก่อน VAT)", numeric: true },
        { key: "over", label: "รายการที่เกิน", numeric: true }, { key: "excess", label: "ยอดเกินรวม", numeric: true },
        { key: "collected", label: "เก็บแล้ว", numeric: true }, { key: "outstanding", label: "ค้างชำระ", numeric: true },
      ],
      rows,
    };
  }

  if (key === "department") {
    const rows = await sql<{ dept: string | null; phones: number; amount: string; excess: string; over: number; collected: string; outstanding: string }[]>`
      SELECT COALESCE(x.department_name_snapshot, 'ไม่ระบุภาค') AS dept, COUNT(*)::int AS phones, SUM(x.amount)::text AS amount,
             SUM(x.excess)::text AS excess, COUNT(*) FILTER (WHERE x.excess > 0)::int AS over,
             COALESCE(SUM(v.amount_collected) FILTER (WHERE c.status <> 'waived'), 0)::text AS collected,
             COALESCE(SUM(v.outstanding) FILTER (WHERE c.status <> 'waived'), 0)::text AS outstanding
      ${base} GROUP BY 1 ORDER BY SUM(x.amount) DESC`;
    return {
      title: "Department Expense",
      columns: [
        { key: "dept", label: "ภาค (ณ รอบบิล)" }, { key: "phones", label: "จำนวนรายการ", numeric: true }, { key: "amount", label: "ค่าใช้จ่ายรวม (ก่อน VAT)", numeric: true },
        { key: "over", label: "รายการที่เกิน", numeric: true }, { key: "excess", label: "ยอดเกินรวม", numeric: true },
        { key: "collected", label: "เก็บแล้ว", numeric: true }, { key: "outstanding", label: "ค้างชำระ", numeric: true },
      ],
      rows,
    };
  }

  if (key === "employee_collection") {
    const rows = await sql<{ code: string | null; name: string | null; dept: string | null; periods: number; due: string; collected: string; outstanding: string; waived: string }[]>`
      SELECT x.employee_code_snapshot AS code, x.employee_name_snapshot AS name, MAX(x.department_name_snapshot) AS dept,
             COUNT(*)::int AS periods, SUM(c.amount_due) FILTER (WHERE c.status <> 'waived')::text AS due,
             COALESCE(SUM(v.amount_collected) FILTER (WHERE c.status <> 'waived'), 0)::text AS collected,
             COALESCE(SUM(v.outstanding) FILTER (WHERE c.status <> 'waived'), 0)::text AS outstanding,
             COALESCE(SUM(c.amount_due) FILTER (WHERE c.status = 'waived'), 0)::text AS waived
      FROM mobile_expense_collections c JOIN mobile_expenses x ON x.id = c.expense_id
      JOIN mobile_invoices i ON i.id = x.invoice_id AND i.status = 'imported'
      JOIN mobile_collection_summary_v v ON v.collection_id = c.id
      WHERE true ${periodCols(f)}
      GROUP BY x.employee_code_snapshot, x.employee_name_snapshot ORDER BY 7 DESC NULLS LAST, 1`;
    return {
      title: "Employee Collection",
      columns: [
        { key: "name", label: "ชื่อ" }, { key: "dept", label: "ภาค" },
        { key: "periods", label: "จำนวนรายการ", numeric: true }, { key: "due", label: "ยอดเรียกเก็บ", numeric: true },
        { key: "collected", label: "เก็บแล้ว", numeric: true }, { key: "outstanding", label: "ค้างชำระ", numeric: true }, { key: "waived", label: "ยกเว้น", numeric: true },
      ],
      rows: rows.map((r) => ({ ...r, name: r.name ?? "ยังไม่ระบุผู้รับผิดชอบ", due: r.due ?? "0.00" })),
    };
  }

  // outstanding
  const rows = await sql<{ code: string | null; name: string | null; dept: string | null; phone: string; y: number; m: number; due: string; collected: string; outstanding: string; status: string; last: string | null }[]>`
    SELECT x.employee_code_snapshot AS code, x.employee_name_snapshot AS name, x.department_name_snapshot AS dept, x.phone_normalized AS phone,
           x.billing_year AS y, x.billing_month AS m, c.amount_due::text AS due, v.amount_collected::text AS collected, v.outstanding::text AS outstanding,
           c.status, (SELECT MAX(p.paid_at)::text FROM mobile_expense_payments p WHERE p.collection_id = c.id AND p.voided_at IS NULL) AS last
    FROM mobile_expense_collections c JOIN mobile_expenses x ON x.id = c.expense_id
    JOIN mobile_invoices i ON i.id = x.invoice_id AND i.status = 'imported'
    JOIN mobile_collection_summary_v v ON v.collection_id = c.id
    WHERE c.status <> 'waived' AND v.outstanding > 0 ${periodCols(f)}
    ORDER BY x.billing_year, x.billing_month, x.employee_code_snapshot`;
  return {
    title: "Outstanding Collection",
    columns: [
      { key: "name", label: "ชื่อ" }, { key: "dept", label: "ภาค" }, { key: "phone", label: "เบอร์" },
      { key: "period", label: "รอบบิล" }, { key: "due", label: "ยอดเรียกเก็บ", numeric: true }, { key: "collected", label: "เก็บแล้ว", numeric: true },
      { key: "outstanding", label: "คงเหลือ", numeric: true }, { key: "status", label: "สถานะ" }, { key: "last", label: "ชำระล่าสุด" },
    ],
    rows: rows.map((r) => ({
      name: r.name ?? "ยังไม่ระบุผู้รับผิดชอบ", dept: r.dept, phone: formatPhone(r.phone), period: `${MONTHS_TH[r.m]} ${r.y}`,
      due: r.due, collected: r.collected, outstanding: r.outstanding, status: COLLECTION_LABEL[r.status], last: r.last,
    })),
  };
}

export { readFilters };
