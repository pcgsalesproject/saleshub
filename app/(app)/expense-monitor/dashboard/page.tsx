import Header from "@/components/Header";
import { getAllowanceForPeriod, getDashboardData, getFilterOptions, readFilters, COLLECTION_LABEL } from "@/lib/mobile-expense/queries";
import { MONTHS_TH, money } from "@/lib/mobile-expense/format";
import FilterBar from "../_components/FilterBar";
import { CollectionStatusChart, ExpenseTrendChart, OverBudgetTrendChart } from "./DashboardCharts";

export const dynamic = "force-dynamic";

const STATUS_COLOR: Record<string, string> = {
  pending: "#f59e0b", notified: "#3b82f6", partially_paid: "#f97316", paid: "#22c55e", waived: "#9ca3af",
};

function Card({ label, value, sub, tone = "default" }: { label: string; value: string; sub?: string; tone?: "default" | "warn" | "good" }) {
  const color = tone === "warn" ? "text-[#c0392b]" : tone === "good" ? "text-green-700" : "text-[#102E5A]";
  return (
    <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
      <p className="text-sm font-medium text-gray-600">{label}</p>
      <p className={`mt-2 text-3xl font-bold ${color}`}>{value}</p>
      {sub && <p className="mt-1 text-xs text-gray-400">{sub}</p>}
    </div>
  );
}

export default async function ExpenseDashboardPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const f = readFilters(sp);
  const [options, data] = await Promise.all([getFilterOptions(), getDashboardData(f)]);
  const { kpi, trend, collection } = data;

  // Allowance shown for the chosen period, or the latest imported period when no month is picked.
  const latest = trend.at(-1);
  const refYear = f.year ?? latest?.year;
  const refMonth = f.month ?? latest?.month;
  const allowance = refYear && refMonth ? await getAllowanceForPeriod(refYear, refMonth) : null;

  const trendData = trend.map((t) => ({
    label: f.year ? MONTHS_TH[t.month] : `${MONTHS_TH[t.month]} ${String(t.year).slice(2)}`,
    expense: Number(t.expense), excess: Number(t.excess), overPhones: t.over_phones,
  }));
  const statusData = collection.map((c) => ({
    name: COLLECTION_LABEL[c.status] ?? c.status, value: c.n, amount: Number(c.amount), color: STATUS_COLOR[c.status] ?? "#9ca3af",
  }));
  const current = { year: f.year?.toString() ?? "", month: f.month?.toString() ?? "", department: f.department?.toString() ?? "", match: f.match ?? "", channel: f.channel ?? "" };
  const empty = trend.length === 0;

  return (
    <div>
      <Header
        title="Expense Monitor – Dashboard"
        subtitle={`ค่าโทรศัพท์มือถือ (ก่อน VAT)${allowance ? ` · วงเงินต่อเบอร์ต่อรอบบิล ${money(allowance)} บาท` : ""}`}
      />
      <FilterBar years={options.years} departments={options.departments} channels={options.channels} current={current} show={{ match: true }} />

      {empty ? (
        <div className="rounded-xl border border-gray-200 bg-white py-20 text-center text-sm text-gray-400">
          ยังไม่มีข้อมูลค่าใช้จ่ายที่นำเข้า — เริ่มจากเมนู Invoice Management
        </div>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Card label="จำนวนเบอร์โทรศัพท์" value={kpi.phones.toLocaleString()} />
            <Card label="ค่าใช้จ่ายรวม (บาท)" value={money(kpi.expense)} />
            <Card label="ยอดเกินวงเงินรวม (บาท)" value={money(kpi.excess)} tone="warn" />
            <Card label="จำนวนเบอร์ที่เกินวงเงิน" value={kpi.over_phones.toLocaleString()} tone="warn" />
            <Card label="ยอดที่ต้องเรียกเก็บ (บาท)" value={money(kpi.to_collect)} sub={Number(kpi.waived) > 0 ? `ยกเว้นแล้ว ${money(kpi.waived)} บาท (ไม่รวม)` : undefined} />
            <Card label="เก็บเงินแล้ว (บาท)" value={money(kpi.collected)} tone="good" />
            <Card label="ค้างชำระ (บาท)" value={money(kpi.pending)} tone="warn" />
          </div>

          <div className="mt-6 grid gap-4 lg:grid-cols-2">
            <section className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
              <h2 className="mb-3 text-sm font-semibold text-gray-700">แนวโน้มค่าใช้จ่ายรายเดือน</h2>
              <ExpenseTrendChart data={trendData} />
            </section>
            <section className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
              <h2 className="mb-3 text-sm font-semibold text-gray-700">แนวโน้มยอดเกินวงเงิน</h2>
              <OverBudgetTrendChart data={trendData} />
            </section>
            <section className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm lg:col-span-2">
              <h2 className="mb-3 text-sm font-semibold text-gray-700">สถานะการเรียกเก็บเงิน</h2>
              <CollectionStatusChart data={statusData} />
            </section>
          </div>
        </>
      )}
    </div>
  );
}
