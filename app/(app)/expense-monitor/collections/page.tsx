import Header from "@/components/Header";
import { getCurrentRole } from "@/lib/roles";
import { COLLECTION_LABEL, getCollectionSummary, getCollections, getFilterOptions, readFilters } from "@/lib/mobile-expense/queries";
import { COLLECTION_CHIP, dateLabel, money, periodLabel } from "@/lib/mobile-expense/format";
import { formatPhone } from "@/lib/mobile-expense/phone";
import FilterBar from "../_components/FilterBar";
import Pager from "../_components/Pager";
import CollectionDialog from "./CollectionDialog";

export const dynamic = "force-dynamic";

export default async function CollectionsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const f = readFilters(sp);
  const [options, data, summary, role] = await Promise.all([getFilterOptions(), getCollections(f), getCollectionSummary(f), getCurrentRole()]);
  const isAdmin = role === "admin";
  const current: Record<string, string> = {
    year: f.year?.toString() ?? "", month: f.month?.toString() ?? "", department: f.department?.toString() ?? "", channel: f.channel ?? "",
    q: f.q ?? "", collection: f.collection ?? "", match: f.match ?? "", pageSize: f.pageSize === 25 ? "" : String(f.pageSize),
  };
  const sum = (k: "due" | "collected" | "outstanding", skipWaived = true) =>
    summary.filter((s) => !(skipWaived && s.status === "waived")).reduce((a, s) => a + Number(s[k]), 0);

  return (
    <div>
      <Header title="Collection Tracking" subtitle="ติดตามยอดที่ต้องเรียกเก็บคืนจากพนักงาน (ส่วนที่เกินวงเงิน)" />
      <div className="mb-4 grid gap-4 sm:grid-cols-3">
        {[["ยอดเรียกเก็บ (ไม่รวมที่ยกเว้น)", sum("due")], ["เก็บแล้ว", sum("collected")], ["ค้างชำระ", sum("outstanding")]].map(([k, v]) => (
          <div key={k as string} className="rounded-xl border border-gray-100 bg-white p-4 shadow-sm">
            <p className="text-xs text-gray-500">{k}</p>
            <p className="mt-1 text-xl font-semibold text-[#102E5A]">{money(v as number)} บาท</p>
          </div>
        ))}
      </div>
      <FilterBar years={options.years} departments={options.departments} channels={options.channels} current={current} show={{ search: true, match: true, collection: true }} />

      <div className="table-wrap">
        {data.rows.length === 0 ? (
          <p className="py-16 text-center text-sm text-gray-400">ไม่พบรายการเรียกเก็บ</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1000px] text-sm">
              <thead className="border-b border-gray-200 bg-gray-50">
                <tr className="text-left text-xs font-semibold text-gray-500">
                  <th className="px-4 py-3">พนักงาน</th>
                  <th className="px-4 py-3">เบอร์</th>
                  <th className="px-4 py-3">รอบบิล</th>
                  <th className="px-4 py-3 text-right">ยอดเกิน</th>
                  <th className="px-4 py-3 text-right">เก็บแล้ว</th>
                  <th className="px-4 py-3 text-right">คงเหลือ</th>
                  <th className="px-4 py-3">วันที่ชำระล่าสุด</th>
                  <th className="px-4 py-3">อ้างอิง</th>
                  <th className="px-4 py-3">สถานะ</th>
                  <th className="px-4 py-3">หมายเหตุ</th>
                  <th className="px-4 py-3" />
                </tr>
              </thead>
              <tbody>
                {data.rows.map((r) => (
                  <tr key={r.id} className="border-b border-gray-50 last:border-0">
                    <td className="px-4 py-2.5">{r.employee_name ? r.employee_name : <span className="text-amber-700">ยังไม่ระบุผู้รับผิดชอบ</span>}<p className="text-xs text-gray-400">{r.department ?? ""}</p></td>
                    <td className="px-4 py-2.5">{formatPhone(r.phone)}</td>
                    <td className="px-4 py-2.5">{periodLabel(r.billing_year, r.billing_month)}</td>
                    <td className="px-4 py-2.5 text-right">{money(r.excess)}</td>
                    <td className="px-4 py-2.5 text-right text-green-700">{money(r.amount_collected)}</td>
                    <td className="px-4 py-2.5 text-right font-medium text-red-600">{money(r.outstanding)}</td>
                    <td className="px-4 py-2.5">{dateLabel(r.last_paid_at)}</td>
                    <td className="px-4 py-2.5">{r.last_payment_ref ?? "-"}</td>
                    <td className="px-4 py-2.5"><span className={`rounded-full px-2 py-0.5 text-xs font-medium ${COLLECTION_CHIP[r.status]}`}>{COLLECTION_LABEL[r.status]}</span></td>
                    <td className="max-w-[12rem] truncate px-4 py-2.5 text-gray-500" title={r.remark ?? undefined}>{r.remark ?? "-"}</td>
                    <td className="px-4 py-2.5 text-right">
                      <CollectionDialog
                        collectionId={r.id}
                        phone={formatPhone(r.phone)}
                        employee={r.employee_name ?? "ยังไม่ระบุผู้รับผิดชอบ"}
                        status={r.status} excess={r.excess} collected={r.amount_collected} outstanding={r.outstanding}
                        remark={r.remark} isAdmin={isAdmin} canPay={r.employee_pk !== null}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pager path="/expense-monitor/collections" params={current} page={data.page} totalPages={data.totalPages} total={data.total} />
      </div>
    </div>
  );
}
