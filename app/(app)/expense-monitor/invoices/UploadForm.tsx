"use client";

import { createBrowserClient } from "@supabase/ssr";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { createInvoiceUpload, registerInvoiceUpload } from "@/lib/actions/mobile-expense";

const MAX_BYTES = 25 * 1024 * 1024;

export default function UploadForm() {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!file) return setError("กรุณาเลือกไฟล์ PDF");
    if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) return setError("รองรับเฉพาะไฟล์ PDF");
    if (file.size > MAX_BYTES) return setError("ไฟล์ต้องมีขนาดไม่เกิน 25 MB");
    setBusy(true);
    try {
      const prepared = await createInvoiceUpload({ size: file.size });
      if (!prepared.ok) return setError(prepared.error);

      const supabase = createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
      const { error: upErr } = await supabase.storage.from("mobile-invoices").uploadToSignedUrl(prepared.path, prepared.token, file, {
        contentType: "application/pdf",
      });
      if (upErr) return setError("อัปโหลดไฟล์ไม่สำเร็จ กรุณาลองใหม่");

      const done = await registerInvoiceUpload({ path: prepared.path, originalFilename: file.name });
      if (!done.ok) return setError(done.error);
      router.push(`/expense-monitor/invoices/${done.id}`);
    } catch {
      setError("เกิดข้อผิดพลาด กรุณาลองใหม่");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="mb-6 rounded-xl border border-gray-200 bg-white p-5">
      <h2 className="mb-4 text-sm font-semibold text-gray-700">อัปโหลดใบแจ้งหนี้ True (ขั้นที่ 1 จาก 5)</h2>
      <div className="flex flex-wrap items-end gap-4">
        <label className="min-w-[16rem] flex-1 text-xs text-gray-500">
          ไฟล์ PDF
          <input className="input mt-1" type="file" accept="application/pdf,.pdf" onChange={(e) => setFile(e.target.files?.[0] ?? null)} required />
        </label>
        <button type="submit" className="btn-primary" disabled={busy}>{busy ? "กำลังอัปโหลด…" : "อัปโหลดและตรวจสอบไฟล์"}</button>
      </div>
      <p className="mt-3 text-xs text-gray-400">
        ระบบอ่านเลขที่ใบแจ้งหนี้ รหัสลูกค้า และงวดบิลจากไฟล์เอง และหาช่องทางจากรหัสลูกค้า (ตั้งค่าที่ Customer Accounts)
        รองรับ PDF แบบข้อความเท่านั้น ไฟล์สแกนต้องใช้ OCR ซึ่งยังไม่รองรับ การอัปโหลดนี้ยังไม่บันทึกข้อมูลค่าใช้จ่ายจนกว่าจะกดยืนยันนำเข้า
      </p>
      {error && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
    </form>
  );
}
