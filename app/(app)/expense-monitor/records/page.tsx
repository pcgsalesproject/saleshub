import Link from "next/link";
import Header from "@/components/Header";
import { getCurrentRole } from "@/lib/roles";
import { getAllowanceForPeriod, getExpenseRecords, getFilterOptions, readFilters, COLLECTION_LABEL } from "@/lib/mobile-expense/queries";
import { COLLECTION_CHIP, MATCH_LABEL, money, periodLabel } from "@/lib/mobile-expense/format";
import { formatPhone } from "@/lib/mobile-expense/phone";
import FilterBar from "../_components/FilterBar";
import Pager from "../_components/Pager";
import ResolveMatchButton from "./ResolveMatchButton";

export const dynamic = "force-dynamic";

const COLS: { key: string; label: string; right?: boolean }[] = [
  { key: "phone", label: "เบอร์โทรศัพท์" },
  { key: "name", label: "ชื่อ" },
  { key: "channel", label: "ช่องทาง" },
  { key: "department", label: "ภาค" },
  { key: "period", label: "รอบบิล" },
  { key: "amount", label: "ค่าใช้จ่าย", right: true },
  { key: "allowance", label: "วงเงิน", right: true },
  { key: "excess", label: "ส่วนเกิน", right: true },
  { key: "status", label: "สถานะ" },
];

export default async function RecordsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const f = readFilters(sp);
  const [options, data, role] = await Promise.all([getFilterOptions(), getExpenseRecords(f), getCurrentRole()]);
  const isAdmin = role === "admin";
  const allowance = f.year && f.month ? await getAllowanceForPeriod(f.year, f.month) : null;

  const current: Record<string, string> = {
    year: f.year?.toString() ?? "", month: f.month?.toString() ?? "", department: f.department?.toString() ?? "", channel: f.channel ?? "",
    q: f.q ?? "", match: f.match ?? "", over: f.overBudget ? "1" : "", collection: f.collection ?? "",
    sort: f.sort ?? "", dir: f.dir === "asc" ? "asc" : "", pageSize: f.pageSize === 25 ? "" : String(f.pageSize),
  };
  const exportQs = new URLSearchParams(Object.entries(current).filter(([, v]) => v)).toString();
  const sortHref = (key: string) => {
    const q = new URLSearchParams(Object.entries(current).filter(([k, v]) => v && k !== "sort" && k !== "dir"));
    q.set("sort", key);
    if (f.sort === key && f.dir !== "asc") q.set("dir", "asc");
    return `/expense-monitor/records?${q.toString()}`;
  };

  return (
    <div>
      <Header
        title="Expense Records"
        subtitle={`ค่าใช้จ่ายรายเบอร์ต่อรอบบิล (ก่อน VAT)${allowance ? ` · วงเงินงวดที่เลือก ${money(allowance)} บาท` : " · วงเงินแสดงตามที่ใช้ในแต่ละงวด"}`}
        actions={<a className="btn-secondary" href={`/expense-monitor/export/records${exportQs ? `?${exportQs}` : ""}`}>Export Excel</a>}
      />
      <FilterBar years={options.years} departments={options.departments} channels={options.channels} current={current} show={{ search: true, match: true, over: true, collection: true }} />

      <div className="table-wrap">
        {data.rows.length === 0 ? (
          <p className="py-16 text-center text-sm text-gray-400">ไม่พบข้อมูล</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1000px] text-sm">
              <thead className="border-b border-gray-200 bg-gray-50">
                <tr className="text-xs font-semibold text-gray-500">
                  {COLS.map((c) => (
                    <th key={c.key} className={`px-4 py-3 ${c.right ? "text-right" : "text-left"}`}>
                      {c.key === "allowance" ? c.label : <Link href={sortHref(c.key)} className="hover:text-[#102E5A]">{c.label}{f.sort === c.key ? (f.dir === "asc" ? " ▲" : " ▼") : ""}</Link>}
                    </th>
                  ))}
                  {isAdmin && <th className="px-4 py-3" />}
                </tr>
              </thead>
              <tbody>
                {data.rows.map((r) => {
                  const over = Number(r.excess) > 0;
                  const m = MATCH_LABEL[r.match_status];
                  return (
                    <tr key={r.id} className={`border-b border-gray-50 last:border-0 ${over ? "bg-red-50/40" : ""}`}>
                      <td className="px-4 py-2.5 font-medium text-gray-900">{formatPhone(r.phone)}</td>
                      <td className="px-4 py-2.5">{r.employee_name ?? <span className="text-gray-400">ยังไม่ระบุ</span>}</td>
                      <td className="px-4 py-2.5 text-gray-600">{r.department ?? "-"}</td>
                      <td className="px-4 py-2.5 text-gray-600">{r.channel ?? "-"}</td>
                      <td className="px-4 py-2.5">{periodLabel(r.billing_year, r.billing_month)}</td>
                      <td className="px-4 py-2.5 text-right">{money(r.amount)}</td>
                      <td className="px-4 py-2.5 text-right text-gray-500">{money(r.allowance)}</td>
                      <td className={`px-4 py-2.5 text-right font-medium ${over ? "text-red-600" : "text-gray-400"}`}>{money(r.excess)}</td>
                      <td className="px-4 py-2.5">
                        {r.match_status !== "matched" ? (
                          <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${m.chip}`} title={r.match_note ?? undefined}>{m.label}</span>
                        ) : r.collection_status ? (
                          <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${COLLECTION_CHIP[r.collection_status]}`}>{COLLECTION_LABEL[r.collection_status]}</span>
                        ) : (
                          <span className="rounded-full bg-gray-50 px-2 py-0.5 text-xs text-gray-500">ไม่เกินวงเงิน</span>
                        )}
                      </td>
                      {isAdmin && (
                        <td className="px-4 py-2.5 text-right">
                          {r.match_status !== "matched" && !(r.amount_collected && Number(r.amount_collected) > 0) && (
                            <ResolveMatchButton expenseId={r.id} phone={formatPhone(r.phone)} note={r.match_note} />
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <Pager path="/expense-monitor/records" params={current} page={data.page} totalPages={data.totalPages} total={data.total} />
      </div>
    </div>
  );
}
