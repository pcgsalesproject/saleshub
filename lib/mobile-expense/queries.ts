import sql from "@/lib/db";
import { requireExpenseViewer } from "./server";

export interface ExpenseFilters {
  year?: number;
  month?: number;
  department?: number;
  channel?: string;
  q?: string;
  match?: "matched" | "needs_review" | "unmatched";
  overBudget?: boolean;
  collection?: string;
  sort?: string;
  dir?: "asc" | "desc";
  page?: number;
  pageSize?: number;
}

export const COLLECTION_STATUSES = ["pending", "notified", "partially_paid", "paid", "waived"] as const;
export const COLLECTION_LABEL: Record<string, string> = {
  pending: "Pending", notified: "Notified", partially_paid: "Partially Paid", paid: "Paid", waived: "Waived",
};

/** Safe filter values from URL search params. */
export function readFilters(params: Record<string, string | string[] | undefined>): ExpenseFilters {
  const one = (k: string) => (Array.isArray(params[k]) ? params[k]![0] : (params[k] as string | undefined)) ?? "";
  const int = (k: string) => (/^\d{1,6}$/.test(one(k)) ? Number(one(k)) : undefined);
  const match = one("match");
  return {
    year: int("year"),
    month: int("month") && int("month")! >= 1 && int("month")! <= 12 ? int("month") : undefined,
    department: int("department"),
    channel: one("channel").slice(0, 60) || undefined,
    q: one("q").trim().slice(0, 100) || undefined,
    match: match === "matched" || match === "needs_review" || match === "unmatched" ? match : undefined,
    overBudget: one("over") === "1",
    collection: (COLLECTION_STATUSES as readonly string[]).includes(one("collection")) ? one("collection") : undefined,
    sort: one("sort") || undefined,
    dir: one("dir") === "asc" ? "asc" : "desc",
    page: int("page") ?? 1,
    pageSize: int("pageSize") && [25, 50, 100].includes(int("pageSize")!) ? int("pageSize") : 25,
  };
}

const SORTS: Record<string, string> = {
  phone: "x.phone_normalized", employee: "x.employee_code_snapshot", name: "x.employee_name_snapshot",
  department: "x.department_name_snapshot", channel: "x.channel_snapshot", period: "x.billing_year, x.billing_month", amount: "x.amount",
  excess: "x.excess", status: "c.status",
};

function where(f: ExpenseFilters) {
  const like = f.q ? `%${f.q.replace(/[\\%_]/g, "\\$&")}%` : null;
  return sql`
    WHERE i.status = 'imported'
    ${f.year ? sql`AND x.billing_year = ${f.year}` : sql``}
    ${f.month ? sql`AND x.billing_month = ${f.month}` : sql``}
    ${f.department ? sql`AND x.department_id_snapshot = ${f.department}` : sql``}
    ${f.match ? sql`AND x.match_status = ${f.match}` : sql``}
    ${f.channel ? sql`AND x.channel_snapshot = ${f.channel}` : sql``}
    ${f.overBudget ? sql`AND x.excess > 0` : sql``}
    ${f.collection ? sql`AND c.status = ${f.collection}` : sql``}
    ${like ? sql`AND (x.phone_normalized ILIKE ${like} OR x.phone_raw ILIKE ${like}
                 OR x.employee_code_snapshot ILIKE ${like} OR x.employee_name_snapshot ILIKE ${like}
                 OR x.department_name_snapshot ILIKE ${like})` : sql``}`;
}

const FROM = sql`
  FROM mobile_expenses x
  JOIN mobile_invoices i ON i.id = x.invoice_id
  LEFT JOIN mobile_expense_collections c ON c.expense_id = x.id
  LEFT JOIN mobile_collection_summary_v v ON v.collection_id = c.id`;

export interface ExpenseRow {
  id: number; billing_year: number; billing_month: number; phone: string; phone_raw: string;
  employee_pk: number | null; employee_code: string | null; employee_name: string | null;
  department: string | null; amount: string; allowance: string; excess: string;
  match_status: string; match_note: string | null; invoice_no: string; channel: string | null;
  collection_id: number | null; collection_status: string | null; amount_collected: string | null; outstanding: string | null;
}

const COLUMNS = sql`
  x.id, x.billing_year, x.billing_month, x.phone_normalized AS phone, x.phone_raw,
  x.employee_pk, x.employee_code_snapshot AS employee_code, x.employee_name_snapshot AS employee_name,
  x.department_name_snapshot AS department, x.amount::text, x.allowance::text, x.excess::text,
  x.match_status, x.match_note, i.invoice_no, x.channel_snapshot AS channel,
  c.id AS collection_id, c.status AS collection_status, v.amount_collected::text, v.outstanding::text`;

export async function getExpenseRecords(f: ExpenseFilters, opts: { all?: boolean } = {}) {
  await requireExpenseViewer();
  const pageSize = opts.all ? 100000 : f.pageSize ?? 25;
  const [{ total }] = await sql<{ total: number }[]>`SELECT COUNT(*)::int AS total ${FROM} ${where(f)}`;
  const totalPages = Math.max(Math.ceil(total / pageSize), 1);
  const page = Math.min(Math.max(f.page ?? 1, 1), totalPages);
  // Sort columns come from the whitelist above only, never from user input directly.
  const sortCols = SORTS[f.sort ?? ""] ?? "x.billing_year, x.billing_month";
  const direction = f.dir === "asc" ? "ASC" : "DESC";
  const orderBy = sql.unsafe(sortCols.split(",").map((c) => `${c.trim()} ${direction}`).join(", "));
  const rows = await sql<ExpenseRow[]>`
    SELECT ${COLUMNS} ${FROM} ${where(f)}
    ORDER BY ${orderBy}, x.phone_normalized ASC
    LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`;
  return { rows, total, page, totalPages, pageSize };
}

export async function getOverBudgetRecords(f: ExpenseFilters, opts: { all?: boolean } = {}) {
  return getExpenseRecords({ ...f, overBudget: true }, opts);
}

export async function getFilterOptions() {
  await requireExpenseViewer();
  const [years, departments, channels] = await Promise.all([
    sql<{ y: number }[]>`SELECT DISTINCT billing_year AS y FROM mobile_expenses ORDER BY y DESC`,
    sql<{ id: number; name: string }[]>`SELECT id, name FROM departments ORDER BY name`,
    sql<{ name: string }[]>`SELECT name FROM mobile_channels ORDER BY sort_order, name`,
  ]);
  return { years: years.map((r) => r.y), departments, channels: channels.map((c) => c.name) };
}

export async function getInvoices() {
  await requireExpenseViewer();
  return sql<{
    id: number; provider: string; invoice_no: string; billing_year: number; billing_month: number; status: string;
    original_filename: string; declared_phone_count: number | null; subtotal: string | null; vat: string | null;
    total: string | null; created_by: string | null; created_at: string; imported_at: string | null; phones: number;
    customer_code: string | null; channel: string | null; mapped_channel: string | null;
  }[]>`
    SELECT i.id, i.provider, i.invoice_no, i.customer_code, i.channel,
           (SELECT a.channel FROM mobile_customer_accounts a WHERE a.customer_code = i.customer_code AND a.is_active) AS mapped_channel,
           i.billing_year, i.billing_month, i.status, i.original_filename,
           i.declared_phone_count, i.subtotal::text, i.vat::text, i.total::text, i.created_by,
           i.created_at::text, i.imported_at::text,
           (SELECT COUNT(*)::int FROM mobile_expenses x WHERE x.invoice_id = i.id) AS phones
    FROM mobile_invoices i ORDER BY i.billing_year DESC, i.billing_month DESC, i.id DESC`;
}

export async function getInvoice(id: number) {
  await requireExpenseViewer();
  const [row] = await sql<Record<string, unknown>[]>`
    SELECT i.*, i.subtotal::text AS subtotal_text, i.vat::text AS vat_text, i.total::text AS total_text,
           i.cycle_start::text AS cycle_start_text, i.cycle_end::text AS cycle_end_text
    FROM mobile_invoices i WHERE i.id = ${id}`;
  return row ?? null;
}

export async function getAllowance() {
  await requireExpenseViewer();
  return sql<{ id: number; allowance_amount: string; effective_from: string; note: string | null; created_by: string | null; created_at: string }[]>`
    SELECT id, allowance_amount::text, effective_from::text, note, created_by, created_at::text
    FROM mobile_allowance_policy ORDER BY effective_from DESC`;
}

/** Allowance for a given period, for column headers and cards. */
export async function getAllowanceForPeriod(year: number, month: number): Promise<string | null> {
  const [row] = await sql<{ a: string }[]>`
    SELECT allowance_amount::text AS a FROM mobile_allowance_policy
    WHERE effective_from <= make_date(${year}, ${month}, 1) ORDER BY effective_from DESC LIMIT 1`;
  return row?.a ?? null;
}

export async function getCollectionSummary(f: ExpenseFilters) {
  await requireExpenseViewer();
  const base = sql`
    FROM mobile_expense_collections c
    JOIN mobile_expenses x ON x.id = c.expense_id
    JOIN mobile_invoices i ON i.id = x.invoice_id AND i.status = 'imported'
    JOIN mobile_collection_summary_v v ON v.collection_id = c.id
    WHERE true
    ${f.year ? sql`AND x.billing_year = ${f.year}` : sql``}
    ${f.month ? sql`AND x.billing_month = ${f.month}` : sql``}
    ${f.department ? sql`AND x.department_id_snapshot = ${f.department}` : sql``}
    ${f.match ? sql`AND x.match_status = ${f.match}` : sql``}
    ${f.channel ? sql`AND x.channel_snapshot = ${f.channel}` : sql``}`;
  const byStatus = await sql<{ status: string; n: number; due: string; collected: string; outstanding: string }[]>`
    SELECT c.status, COUNT(*)::int AS n, SUM(c.amount_due)::text AS due,
           SUM(v.amount_collected)::text AS collected, SUM(v.outstanding)::text AS outstanding ${base} GROUP BY c.status`;
  return byStatus;
}

export async function getCollections(f: ExpenseFilters) {
  await requireExpenseViewer();
  const pageSize = f.pageSize ?? 25;
  const like = f.q ? `%${f.q.replace(/[\\%_]/g, "\\$&")}%` : null;
  const cond = sql`
    WHERE i.status = 'imported'
    ${f.year ? sql`AND x.billing_year = ${f.year}` : sql``}
    ${f.month ? sql`AND x.billing_month = ${f.month}` : sql``}
    ${f.department ? sql`AND x.department_id_snapshot = ${f.department}` : sql``}
    ${f.collection ? sql`AND c.status = ${f.collection}` : sql``}
    ${f.match ? sql`AND x.match_status = ${f.match}` : sql``}
    ${f.channel ? sql`AND x.channel_snapshot = ${f.channel}` : sql``}
    ${like ? sql`AND (x.phone_normalized ILIKE ${like} OR x.employee_code_snapshot ILIKE ${like} OR x.employee_name_snapshot ILIKE ${like})` : sql``}`;
  const from = sql`
    FROM mobile_expense_collections c
    JOIN mobile_expenses x ON x.id = c.expense_id
    JOIN mobile_invoices i ON i.id = x.invoice_id
    JOIN mobile_collection_summary_v v ON v.collection_id = c.id`;
  const [{ total }] = await sql<{ total: number }[]>`SELECT COUNT(*)::int AS total ${from} ${cond}`;
  const totalPages = Math.max(Math.ceil(total / pageSize), 1);
  const page = Math.min(Math.max(f.page ?? 1, 1), totalPages);
  const rows = await sql<{
    id: number; expense_id: number; status: string; phone: string; employee_pk: number | null; employee_code: string | null;
    employee_name: string | null; department: string | null; billing_year: number; billing_month: number;
    excess: string; amount_collected: string; outstanding: string; remark: string | null; updated_by: string | null;
    updated_at: string; last_paid_at: string | null; last_payment_ref: string | null; match_status: string;
  }[]>`
    SELECT c.id, c.expense_id, c.status, x.phone_normalized AS phone, x.employee_pk, x.employee_code_snapshot AS employee_code,
           x.employee_name_snapshot AS employee_name, x.department_name_snapshot AS department,
           x.billing_year, x.billing_month, c.amount_due::text AS excess, v.amount_collected::text, v.outstanding::text,
           c.remark, c.updated_by, c.updated_at::text, x.match_status,
           (SELECT MAX(p.paid_at)::text FROM mobile_expense_payments p WHERE p.collection_id = c.id AND p.voided_at IS NULL) AS last_paid_at,
           (SELECT p.payment_ref FROM mobile_expense_payments p WHERE p.collection_id = c.id AND p.voided_at IS NULL
              ORDER BY p.paid_at DESC, p.id DESC LIMIT 1) AS last_payment_ref
    ${from} ${cond}
    ORDER BY x.billing_year DESC, x.billing_month DESC, x.phone_normalized
    LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`;
  return { rows, total, page, totalPages, pageSize };
}

export async function getPayments(collectionId: number) {
  await requireExpenseViewer();
  return sql<{ id: number; amount: string; paid_at: string; payment_ref: string | null; remark: string | null;
    created_by: string | null; created_at: string; voided_at: string | null; void_reason: string | null }[]>`
    SELECT id, amount::text, paid_at::text, payment_ref, remark, created_by, created_at::text, voided_at::text, void_reason
    FROM mobile_expense_payments WHERE collection_id = ${collectionId} ORDER BY paid_at DESC, id DESC`;
}

export async function getDashboardData(f: ExpenseFilters) {
  await requireExpenseViewer();
  const cond = sql`
    WHERE i.status = 'imported'
    ${f.year ? sql`AND x.billing_year = ${f.year}` : sql``}
    ${f.month ? sql`AND x.billing_month = ${f.month}` : sql``}
    ${f.department ? sql`AND x.department_id_snapshot = ${f.department}` : sql``}
    ${f.match ? sql`AND x.match_status = ${f.match}` : sql``}
    ${f.channel ? sql`AND x.channel_snapshot = ${f.channel}` : sql``}`;
  // Trend charts keep showing the whole year (or all years) even when one month is picked for the cards.
  const trendCond = sql`
    WHERE i.status = 'imported'
    ${f.year ? sql`AND x.billing_year = ${f.year}` : sql``}
    ${f.department ? sql`AND x.department_id_snapshot = ${f.department}` : sql``}
    ${f.match ? sql`AND x.match_status = ${f.match}` : sql``}
    ${f.channel ? sql`AND x.channel_snapshot = ${f.channel}` : sql``}`;
  const from = sql`
    FROM mobile_expenses x JOIN mobile_invoices i ON i.id = x.invoice_id
    LEFT JOIN mobile_expense_collections c ON c.expense_id = x.id
    LEFT JOIN mobile_collection_summary_v v ON v.collection_id = c.id`;
  const [[kpi], trend, collection] = await Promise.all([
    sql<{ phones: number; expense: string; excess: string; over_phones: number; to_collect: string; collected: string; pending: string; waived: string }[]>`
      SELECT COUNT(DISTINCT x.phone_normalized)::int AS phones,
             COALESCE(SUM(x.amount), 0)::text AS expense,
             COALESCE(SUM(x.excess), 0)::text AS excess,
             COUNT(*) FILTER (WHERE x.excess > 0)::int AS over_phones,
             COALESCE(SUM(c.amount_due) FILTER (WHERE c.status <> 'waived'), 0)::text AS to_collect,
             COALESCE(SUM(v.amount_collected) FILTER (WHERE c.status <> 'waived'), 0)::text AS collected,
             COALESCE(SUM(v.outstanding) FILTER (WHERE c.status <> 'waived'), 0)::text AS pending,
             COALESCE(SUM(c.amount_due) FILTER (WHERE c.status = 'waived'), 0)::text AS waived
      ${from} ${cond}`,
    sql<{ year: number; month: number; expense: string; excess: string; over_phones: number; phones: number }[]>`
      SELECT x.billing_year AS year, x.billing_month AS month, SUM(x.amount)::text AS expense, SUM(x.excess)::text AS excess,
             COUNT(*) FILTER (WHERE x.excess > 0)::int AS over_phones, COUNT(*)::int AS phones
      ${from} ${trendCond} GROUP BY 1, 2 ORDER BY 1, 2`,
    sql<{ status: string; n: number; amount: string }[]>`
      SELECT c.status, COUNT(*)::int AS n, SUM(c.amount_due)::text AS amount
      ${from} ${cond} AND c.id IS NOT NULL GROUP BY c.status`,
  ]);
  return { kpi, trend, collection };
}

export async function getNeedsReviewCount(): Promise<number> {
  await requireExpenseViewer();
  const [r] = await sql<{ n: number }[]>`
    SELECT COUNT(*)::int AS n FROM mobile_expenses x JOIN mobile_invoices i ON i.id = x.invoice_id
    WHERE i.status = 'imported' AND x.match_status <> 'matched'`;
  return r.n;
}

export async function getCustomerAccounts() {
  await requireExpenseViewer();
  const [accounts, channels] = await Promise.all([
    sql<{ customer_code: string; channel: string; account_name: string | null; is_active: boolean; updated_by: string | null; updated_at: string; invoices: number }[]>`
      SELECT a.customer_code, a.channel, a.account_name, a.is_active, a.updated_by, a.updated_at::text,
             (SELECT COUNT(*)::int FROM mobile_invoices i WHERE i.customer_code = a.customer_code AND i.status = 'imported') AS invoices
      FROM mobile_customer_accounts a ORDER BY a.channel, a.customer_code`,
    sql<{ name: string }[]>`SELECT name FROM mobile_channels ORDER BY sort_order, name`,
  ]);
  return { accounts, channels: channels.map((c) => c.name) };
}
