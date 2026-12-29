import Link from "next/link";
import Header from "@/components/Header";
import { getFilterOptions, readFilters } from "@/lib/mobile-expense/queries";
import { REPORTS, getReport, type ReportKey } from "@/lib/mobile-expense/reports";
import { money } from "@/lib/mobile-expense/format";
import FilterBar from "../_components/FilterBar";

export const dynamic = "force-dynamic";

export default async function ReportsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const f = readFilters(sp);
  const pick = Array.isArray(sp.report) ? sp.report[0] : sp.report;
  const key = (REPORTS.find((r) => r.key === pick)?.key ?? "monthly") as ReportKey;
  const [options, table] = await Promise.all([getFilterOptions(), getReport(key, f)]);

  const current: Record<string, string> = {
    year: f.year?.toString() ?? "", month: f.month?.toString() ?? "", department: f.department?.toString() ?? "", match: f.match ?? "", channel: f.channel ?? "", report: key,
  };
  const qs = new URLSearchParams(Object.entries(current).filter(([k, v]) => v && k !== "report")).toString();

  return (
    <div>
      <Header
        title="Reports"
        subtitle="รายงานค่าโทรศัพท์และการเรียกเก็บ (ก่อน VAT) · ส่งออก Excel ได้ทุกรายงาน"
        actions={<a className="btn-primary" href={`/expense-monitor/export/${key}${qs ? `?${qs}` : ""}`}>Export Excel</a>}
      />
      <div className="mb-4 flex flex-wrap gap-2">
        {REPORTS.map((r) => (
          <Link
            key={r.key}
            href={`/expense-monitor/reports?${new URLSearchParams({ ...Object.fromEntries(new URLSearchParams(qs)), report: r.key }).toString()}`}
            title={r.description}
            className={`rounded-lg border px-3 py-2 text-sm font-medium ${r.key === key ? "border-[#102E5A] bg-[#102E5A] text-white" : "border-gray-200 bg-white text-gray-600 hover:bg-gray-50"}`}
          >
            {r.title}
          </Link>
        ))}
      </div>
      <FilterBar years={options.years} departments={options.departments} channels={options.channels} current={current} show={{ match: true }} />

      <div className="table-wrap">
        {table.rows.length === 0 ? (
          <p className="py-16 text-center text-sm text-gray-400">ไม่พบข้อมูล</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[800px] text-sm">
              <thead className="border-b border-gray-200 bg-gray-50">
                <tr className="text-xs font-semibold text-gray-500">
                  {table.columns.map((c) => <th key={c.key} className={`px-4 py-3 ${c.numeric ? "text-right" : "text-left"}`}>{c.label}</th>)}
                </tr>
              </thead>
              <tbody>
                {table.rows.slice(0, 500).map((row, i) => (
                  <tr key={i} className="border-b border-gray-50 last:border-0">
                    {table.columns.map((c) => (
                      <td key={c.key} className={`px-4 py-2.5 ${c.numeric ? "text-right" : ""}`}>
                        {c.numeric && typeof row[c.key] === "string" && /^-?\d+(\.\d+)?$/.test(row[c.key] as string) ? money(row[c.key] as string) : (row[c.key] ?? "-")}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {table.rows.length > 500 && <p className="border-t border-gray-100 px-5 py-3 text-xs text-gray-500">แสดง 500 จาก {table.rows.length.toLocaleString()} แถว — ส่งออก Excel เพื่อดูทั้งหมด</p>}
      </div>
    </div>
  );
}
