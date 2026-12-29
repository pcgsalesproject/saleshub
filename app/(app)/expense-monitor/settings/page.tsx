import Header from "@/components/Header";
import sql from "@/lib/db";
import { requireExpenseAdmin } from "@/lib/mobile-expense/server";
import { getAllowance } from "@/lib/mobile-expense/queries";
import { dateLabel, money } from "@/lib/mobile-expense/format";
import AllowanceForm from "./AllowanceForm";

export const dynamic = "force-dynamic";

export default async function ExpenseSettingsPage() {
  await requireExpenseAdmin();
  const [policies, [latest]] = await Promise.all([
    getAllowance(),
    sql<{ y: number | null; m: number | null }[]>`
      SELECT billing_year AS y, billing_month AS m FROM mobile_invoices WHERE status = 'imported'
      ORDER BY billing_year DESC, billing_month DESC LIMIT 1`,
  ]);
  // Earliest date a new allowance may start: the month after the latest imported billing period (or next month if none).
  const base = latest?.y ? new Date(Date.UTC(latest.y, latest.m!, 1)) : new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth() + 1, 1));
  const minDate = base.toISOString().slice(0, 10);

  return (
    <div>
      <Header title="Allowance Setting" subtitle="วงเงินค่าโทรศัพท์ต่อเบอร์ต่อรอบบิล ใช้เหมือนกันทั้งบริษัท" />
      <AllowanceForm minDate={minDate} />

      <div className="table-wrap">
        <table className="w-full text-sm">
          <thead className="border-b border-gray-200 bg-gray-50">
            <tr className="text-left text-xs font-semibold text-gray-500">
              <th className="px-5 py-3">เริ่มมีผลตั้งแต่</th>
              <th className="px-5 py-3 text-right">วงเงิน (บาท)</th>
              <th className="px-5 py-3">หมายเหตุ</th>
              <th className="px-5 py-3">ตั้งโดย</th>
              <th className="px-5 py-3">เมื่อ</th>
            </tr>
          </thead>
          <tbody>
            {policies.map((p, i) => (
              <tr key={p.id} className="border-b border-gray-50 last:border-0">
                <td className="px-5 py-3 font-medium">{dateLabel(p.effective_from)} {i === 0 && <span className="ml-2 rounded-full bg-green-50 px-2 py-0.5 text-xs text-green-700">ล่าสุด</span>}</td>
                <td className="px-5 py-3 text-right">{money(p.allowance_amount)}</td>
                <td className="px-5 py-3 text-gray-500">{p.note ?? "-"}</td>
                <td className="px-5 py-3 text-gray-500">{p.created_by ?? "-"}</td>
                <td className="px-5 py-3 text-gray-500">{dateLabel(p.created_at)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
