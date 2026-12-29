"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { confirmInvoiceImport, parseInvoice, previewInvoice, setInvoiceCycle, voidInvoice } from "@/lib/actions/mobile-expense";

interface Props {
  id: number;
  status: string;
  canConfirm: boolean;
  cycleStart: string | null;
  cycleEnd: string | null;
}

export default function Workflow({ id, status, canConfirm, cycleStart, cycleEnd }: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [start, setStart] = useState(cycleStart ?? "");
  const [end, setEnd] = useState(cycleEnd ?? "");

  async function run<T extends { ok: boolean }>(name: string, fn: () => Promise<T & ({ ok: true } | { ok: false; error: string })>, after?: (r: T) => void) {
    setBusy(name);
    setError(null);
    setMessage(null);
    try {
      const res = await fn();
      if (!res.ok) setError((res as { error: string }).error);
      else { after?.(res as T); router.refresh(); }
    } catch {
      setError("เกิดข้อผิดพลาด กรุณาลองใหม่");
    } finally {
      setBusy(null);
    }
  }

  const isDraft = status === "uploaded" || status === "failed" || status === "parsed" || status === "validated";

  return (
    <div className="mb-6 rounded-xl border border-gray-200 bg-white p-5">
      <div className="flex flex-wrap items-center gap-3">
        {isDraft && (
          <button className="btn-secondary" disabled={busy !== null} onClick={() => run("parse", () => parseInvoice(id), () => setMessage("อ่านข้อมูลจากไฟล์แล้ว"))}>
            {busy === "parse" ? "กำลังอ่านไฟล์…" : status === "uploaded" || status === "failed" ? "2. อ่านข้อมูลจาก PDF" : "อ่านข้อมูลจาก PDF ใหม่"}
          </button>
        )}
        {(status === "parsed" || status === "validated") && (
          <>
            <button className="btn-secondary" disabled={busy !== null} onClick={() => run("check", () => previewInvoice(id), () => setMessage("ตรวจสอบข้อมูลแล้ว"))}>
              {busy === "check" ? "กำลังตรวจสอบ…" : "3-4. ตรวจสอบข้อมูล"}
            </button>
            <button
              className="btn-primary"
              disabled={busy !== null || !canConfirm}
              title={canConfirm ? undefined : "ต้องผ่านการตรวจสอบทุกข้อก่อน"}
              onClick={() => {
                if (!window.confirm("ยืนยันนำเข้าข้อมูลค่าใช้จ่ายของใบแจ้งหนี้นี้? หลังนำเข้าแล้วไม่สามารถแก้ตัวเลขหรือยกเลิกได้")) return;
                run("confirm", () => confirmInvoiceImport(id), (r) => {
                  const x = r as unknown as { imported: number; collections: number };
                  setMessage(`นำเข้า ${x.imported} เบอร์ สร้างรายการเรียกเก็บ ${x.collections} รายการ`);
                });
              }}
            >
              {busy === "confirm" ? "กำลังนำเข้า…" : "5-6. ยืนยันนำเข้าและบันทึก"}
            </button>
          </>
        )}
        {status !== "imported" && status !== "voided" && (
          <button
            className="btn-danger ml-auto"
            disabled={busy !== null}
            onClick={() => {
              const reason = window.prompt("เหตุผลที่ยกเลิกใบแจ้งหนี้นี้ (ยังไม่เคยนำเข้า)");
              if (reason) run("void", () => voidInvoice(id, reason));
            }}
          >
            ยกเลิกใบแจ้งหนี้
          </button>
        )}
      </div>

      {(status === "parsed" || status === "validated") && (
        <div className="mt-4 flex flex-wrap items-end gap-3 border-t border-gray-100 pt-4">
          <label className="text-xs text-gray-500">
            รอบบิลเริ่ม
            <input type="date" className="input mt-1" value={start} onChange={(e) => setStart(e.target.value)} />
          </label>
          <label className="text-xs text-gray-500">
            รอบบิลสิ้นสุด
            <input type="date" className="input mt-1" value={end} onChange={(e) => setEnd(e.target.value)} />
          </label>
          <button className="btn-secondary" disabled={busy !== null || !start || !end} onClick={() => run("cycle", () => setInvoiceCycle(id, start, end), () => setMessage("บันทึกรอบบิลแล้ว"))}>
            บันทึกรอบบิล
          </button>
          <p className="basis-full text-xs text-gray-400">
            รอบบิลใช้ตัดสินว่าใครถือเบอร์ในช่วงนั้น ค่าเริ่มต้นคือวันที่ 10 ของเดือนก่อนหน้าถึงวันที่ 9 ของเดือนที่เรียกเก็บ ข้อความไทยในไฟล์อ่านไม่ได้ จึงกรุณาตรวจให้ตรงกับใบแจ้งหนี้
          </p>
        </div>
      )}

      {error && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      {message && <p className="mt-3 rounded-lg bg-green-50 px-3 py-2 text-sm text-green-700">{message}</p>}
    </div>
  );
}
