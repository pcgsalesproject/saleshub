import Link from "next/link";
import Header from "@/components/Header";
import { requireExpenseAdmin } from "@/lib/mobile-expense/server";
import { getInvoices } from "@/lib/mobile-expense/queries";
import { INVOICE_STATUS, dateLabel, money, periodLabel } from "@/lib/mobile-expense/format";
import UploadForm from "./UploadForm";

export const dynamic = "force-dynamic";

export default async function InvoicesPage() {
  await requireExpenseAdmin();
  const invoices = await getInvoices();

  return (
    <div>
      <Header title="Invoice Management" subtitle="อัปโหลด ตรวจสอบ และนำเข้าใบแจ้งหนี้ค่าโทรศัพท์ (ข้อมูลจริงถูกบันทึกเมื่อ Admin ยืนยันเท่านั้น)" />
      <UploadForm />

      <div className="table-wrap">
        {invoices.length === 0 ? (
          <p className="py-16 text-center text-sm text-gray-400">ยังไม่มีใบแจ้งหนี้</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1000px] text-sm">
              <thead className="border-b border-gray-200 bg-gray-50">
                <tr className="text-left text-xs font-semibold text-gray-500">
                  <th className="px-5 py-3">งวด</th>
                  <th className="px-5 py-3">เลขที่ใบแจ้งหนี้</th>
                  <th className="px-5 py-3">รหัสลูกค้า</th>
                  <th className="px-5 py-3">ช่องทาง</th>
                  <th className="px-5 py-3 text-right">เบอร์</th>
                  <th className="px-5 py-3 text-right">ก่อน VAT</th>
                  <th className="px-5 py-3">สถานะ</th>
                  <th className="px-5 py-3">อัปโหลดเมื่อ</th>
                  <th className="px-5 py-3"></th>
                </tr>
              </thead>
              <tbody>
                {invoices.map((i) => {
                  const st = INVOICE_STATUS[i.status] ?? { label: i.status, chip: "bg-gray-100 text-gray-700" };
                  return (
                    <tr key={i.id} className="border-b border-gray-50 last:border-0 hover:bg-gray-50/50">
                      <td className="px-5 py-3 font-medium text-gray-900">{periodLabel(i.billing_year, i.billing_month)}</td>
                      <td className="px-5 py-3">{i.invoice_no}</td>
                      <td className="px-5 py-3">{i.customer_code ?? "-"}</td>
                      <td className="px-5 py-3">{i.channel ?? i.mapped_channel ?? <span className="text-amber-700">ยังไม่กำหนด</span>}</td>
                      <td className="px-5 py-3 text-right">{i.phones || i.declared_phone_count || "-"}</td>
                      <td className="px-5 py-3 text-right">{money(i.subtotal)}</td>
                      <td className="px-5 py-3"><span className={`rounded-full px-2.5 py-1 text-xs font-medium ${st.chip}`}>{st.label}</span></td>
                      <td className="px-5 py-3 text-gray-500">{dateLabel(i.created_at)} · {i.created_by ?? "-"}</td>
                      <td className="px-5 py-3 text-right"><Link className="btn-outline" href={`/expense-monitor/invoices/${i.id}`}>เปิด</Link></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
