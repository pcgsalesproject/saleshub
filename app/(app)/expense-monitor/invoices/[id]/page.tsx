import Link from "next/link";
import { notFound } from "next/navigation";
import Header from "@/components/Header";
import { getInvoicePreview } from "@/lib/actions/mobile-expense";
import { BUCKET, requireExpenseAdmin } from "@/lib/mobile-expense/server";
import { getInvoice } from "@/lib/mobile-expense/queries";
import { createClient } from "@/lib/supabase/server";
import { INVOICE_STATUS, money, periodLabel } from "@/lib/mobile-expense/format";
import PreviewTable from "./PreviewTable";
import Workflow from "./Workflow";

export const dynamic = "force-dynamic";

export default async function InvoiceDetailPage({ params }: { params: Promise<{ id: string }> }) {
  await requireExpenseAdmin();
  const { id: rawId } = await params;
  if (!/^\d+$/.test(rawId)) notFound();
  const id = Number(rawId);
  const invoice = await getInvoice(id);
  if (!invoice) notFound();

  const status = invoice.status as string;
  const st = INVOICE_STATUS[status] ?? { label: status, chip: "bg-gray-100 text-gray-700" };
  const showPreview = status === "parsed" || status === "validated";
  const result = showPreview ? await getInvoicePreview(id) : null;
  const preview = result?.ok ? result.preview : null;

  const supabase = await createClient();
  const { data: signed } = await supabase.storage.from(BUCKET).createSignedUrl(String(invoice.file_path), 600);
  const warnings = (invoice.parse_warnings as string[] | null) ?? [];

  return (
    <div>
      <Header
        title={`ใบแจ้งหนี้ ${invoice.invoice_no} · ${periodLabel(Number(invoice.billing_year), Number(invoice.billing_month))}`}
        subtitle={`${invoice.provider} · รหัสลูกค้า ${invoice.customer_code ?? "-"}${invoice.channel ? ` · ${invoice.channel}` : ""} · ${invoice.original_filename}`}
        actions={
          <>
            <span className={`rounded-full px-3 py-1 text-xs font-medium ${st.chip}`}>{st.label}</span>
            {signed?.signedUrl && <a className="btn-secondary" href={signed.signedUrl} target="_blank" rel="noreferrer">ดูไฟล์ต้นฉบับ</a>}
            <Link className="btn-secondary" href="/expense-monitor/invoices">กลับ</Link>
          </>
        }
      />

      <Workflow
        id={id}
        status={status}
        canConfirm={Boolean(preview?.canConfirm)}
        cycleStart={(invoice.cycle_start_text as string | null) ?? null}
        cycleEnd={(invoice.cycle_end_text as string | null) ?? null}
      />

      {status === "voided" && <p className="mb-4 rounded-lg bg-gray-100 px-4 py-3 text-sm text-gray-600">ยกเลิกแล้ว: {String(invoice.void_reason ?? "-")}</p>}
      {status === "imported" && (
        <p className="mb-4 rounded-lg bg-green-50 px-4 py-3 text-sm text-green-700">
          นำเข้าแล้วโดย {String(invoice.imported_by ?? "-")} · <Link className="underline" href="/expense-monitor/records">ดู Expense Records</Link>
        </p>
      )}
      {warnings.length > 0 && (
        <ul className="mb-4 list-disc rounded-lg bg-amber-50 px-8 py-3 text-sm text-amber-800">
          {warnings.map((w, i) => <li key={i}>{w}</li>)}
        </ul>
      )}
      {result && !result.ok && <p className="mb-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{result.error}</p>}

      {preview && (
        <>
          <section className="mb-6 rounded-xl border border-gray-200 bg-white p-5">
            <h2 className="mb-3 text-sm font-semibold text-gray-700">ผลการตรวจสอบ</h2>
            <ul className="space-y-1.5 text-sm">
              {preview.checks.map((c) => (
                <li key={c.code} className={c.ok ? "text-green-700" : "text-red-700"}>
                  {c.ok ? "✓" : "✗"} {c.message}
                </li>
              ))}
            </ul>
            {!preview.canConfirm && <p className="mt-3 text-sm font-medium text-red-700">ยังนำเข้าไม่ได้: ต้องผ่านทุกข้อ ระบบจะไม่เดาข้อมูลที่อ่านไม่ได้</p>}
          </section>

          <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              ["จำนวนเบอร์", String(preview.summary.phones)],
              ["ยอดรวมก่อน VAT", money(preview.summary.totalAmount)],
              [`เกินวงเงิน (${money(preview.allowance)}) `, `${preview.summary.overBudget} เบอร์ · ${money(preview.summary.totalExcess)} บาท`],
              ["จับคู่พนักงาน", `${preview.summary.matched} ตรง · ${preview.summary.needsReview} ต้องตรวจ · ${preview.summary.unmatched} ไม่พบ`],
            ].map(([k, v]) => (
              <div key={k} className="rounded-xl border border-gray-100 bg-white p-4 shadow-sm">
                <p className="text-xs text-gray-500">{k}</p>
                <p className="mt-1 text-base font-semibold text-[#102E5A]">{v}</p>
              </div>
            ))}
          </div>

          <PreviewTable rows={preview.rows} />
        </>
      )}
    </div>
  );
}
