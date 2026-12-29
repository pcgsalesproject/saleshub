"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { updateAllowance } from "@/lib/actions/mobile-expense";

export default function AllowanceForm({ minDate }: { minDate: string }) {
  const router = useRouter();
  const [amount, setAmount] = useState("");
  const [from, setFrom] = useState(minDate);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!window.confirm(`ตั้งวงเงินใหม่ ${amount} บาทต่อเบอร์ ตั้งแต่รอบบิล ${from}?\nมีผลกับงวดที่นำเข้าหลังจากนี้เท่านั้น ข้อมูลย้อนหลังไม่เปลี่ยน`)) return;
    setBusy(true);
    setError(null);
    setDone(false);
    const res = await updateAllowance(amount, from, note);
    setBusy(false);
    if (!res.ok) return setError(res.error);
    setDone(true);
    setAmount("");
    setNote("");
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="mb-6 rounded-xl border border-gray-200 bg-white p-5">
      <h2 className="mb-4 text-sm font-semibold text-gray-700">กำหนดวงเงินใหม่</h2>
      <div className="grid gap-4 sm:grid-cols-3">
        <label className="text-xs text-gray-500">
          วงเงินต่อเบอร์ต่อรอบบิล (บาท)
          <input className="input mt-1" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} required />
        </label>
        <label className="text-xs text-gray-500">
          เริ่มมีผลตั้งแต่เดือน (วันที่ 1)
          <input className="input mt-1" type="date" min={minDate} value={from} onChange={(e) => setFrom(e.target.value)} required />
        </label>
        <label className="text-xs text-gray-500">
          หมายเหตุ
          <input className="input mt-1" value={note} onChange={(e) => setNote(e.target.value)} />
        </label>
      </div>
      <p className="mt-3 text-xs text-gray-400">วงเงินใหม่ใช้กับงวดที่นำเข้าตั้งแต่เดือนที่ระบุเป็นต้นไป งวดที่นำเข้าแล้วเก็บวงเงินเดิมไว้ตามที่ใช้จริง</p>
      {error && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      {done && <p className="mt-3 rounded-lg bg-green-50 px-3 py-2 text-sm text-green-700">บันทึกวงเงินใหม่แล้ว</p>}
      <div className="mt-4"><button className="btn-primary" disabled={busy}>{busy ? "กำลังบันทึก…" : "บันทึกวงเงิน"}</button></div>
    </form>
  );
}
