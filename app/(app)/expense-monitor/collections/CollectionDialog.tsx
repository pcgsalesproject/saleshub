"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { listPayments, recordPayment, updateCollectionStatus, voidPayment } from "@/lib/actions/mobile-expense";

type Payment = Awaited<ReturnType<typeof listPayments>>[number];

interface Props {
  collectionId: number;
  phone: string;
  employee: string;
  status: string;
  excess: string;
  collected: string;
  outstanding: string;
  remark: string | null;
  isAdmin: boolean;
  canPay: boolean;
}

const money = (v: string) => Number(v).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const today = () => new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);

export default function CollectionDialog(p: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [amount, setAmount] = useState("");
  const [paidAt, setPaidAt] = useState(today());
  const [ref, setRef] = useState("");
  const [remark, setRemark] = useState(p.remark ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    try { setPayments(await listPayments(p.collectionId)); } catch { setError("โหลดประวัติการชำระไม่สำเร็จ"); }
  }
  function openDialog() {
    setOpen(true);
    setAmount(p.outstanding);
    load();
  }
  async function act(fn: () => Promise<{ ok: boolean } & ({ ok: true } | { ok: false; error: string })>) {
    setBusy(true);
    setError(null);
    const res = await fn();
    setBusy(false);
    if (!res.ok) return setError((res as { error: string }).error);
    await load();
    router.refresh();
  }

  const editable = p.isAdmin && p.status !== "paid";

  return (
    <>
      <button className="btn-outline" onClick={openDialog}>{p.isAdmin ? "จัดการ" : "ประวัติ"}</button>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-auto rounded-xl bg-white p-5 shadow-xl">
            <h3 className="text-base font-semibold text-gray-900">{p.employee} · {p.phone}</h3>
            <div className="mt-3 grid grid-cols-3 gap-3 text-center text-sm">
              <div className="rounded-lg bg-gray-50 p-3"><p className="text-xs text-gray-500">ยอดเรียกเก็บ</p><p className="font-semibold">{money(p.excess)}</p></div>
              <div className="rounded-lg bg-green-50 p-3"><p className="text-xs text-gray-500">เก็บแล้ว</p><p className="font-semibold text-green-700">{money(p.collected)}</p></div>
              <div className="rounded-lg bg-red-50 p-3"><p className="text-xs text-gray-500">ค้างชำระ</p><p className="font-semibold text-red-600">{money(p.outstanding)}</p></div>
            </div>

            <h4 className="mt-5 text-sm font-semibold text-gray-700">ประวัติการชำระ</h4>
            <div className="mt-2 overflow-x-auto rounded-lg border border-gray-100">
              <table className="w-full text-sm">
                <thead className="bg-gray-50 text-xs text-gray-500">
                  <tr><th className="px-3 py-2 text-left">วันที่</th><th className="px-3 py-2 text-right">จำนวน</th><th className="px-3 py-2 text-left">อ้างอิง</th><th className="px-3 py-2 text-left">บันทึกโดย</th><th /></tr>
                </thead>
                <tbody>
                  {payments.length === 0 && <tr><td colSpan={5} className="px-3 py-4 text-center text-xs text-gray-400">ยังไม่มีการชำระ</td></tr>}
                  {payments.map((x) => (
                    <tr key={x.id} className={`border-t border-gray-50 ${x.voided_at ? "text-gray-400 line-through" : ""}`}>
                      <td className="px-3 py-2">{x.paid_at.slice(0, 10)}</td>
                      <td className="px-3 py-2 text-right">{money(x.amount)}</td>
                      <td className="px-3 py-2">{x.payment_ref ?? "-"}{x.remark ? ` · ${x.remark}` : ""}</td>
                      <td className="px-3 py-2 text-xs">{x.created_by ?? "-"}</td>
                      <td className="px-3 py-2 text-right">
                        {p.isAdmin && !x.voided_at && (
                          <button className="btn-danger" disabled={busy} onClick={() => {
                            const reason = window.prompt("เหตุผลที่ยกเลิกรายการชำระนี้");
                            if (reason) act(() => voidPayment(x.id, reason));
                          }}>ยกเลิก</button>
                        )}
                        {x.voided_at && <span className="text-xs no-underline">ยกเลิก: {x.void_reason}</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {editable && p.status !== "waived" && p.canPay && (
              <form className="mt-5 grid gap-3 sm:grid-cols-4" onSubmit={(e) => { e.preventDefault(); act(() => recordPayment({ collectionId: p.collectionId, amount, paidAt, paymentRef: ref })); setRef(""); }}>
                <label className="text-xs text-gray-500">จำนวนเงิน<input className="input mt-1" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} required /></label>
                <label className="text-xs text-gray-500">วันที่ชำระ<input className="input mt-1" type="date" max={today()} value={paidAt} onChange={(e) => setPaidAt(e.target.value)} required /></label>
                <label className="text-xs text-gray-500 sm:col-span-2">เลขอ้างอิงการชำระ<input className="input mt-1" value={ref} onChange={(e) => setRef(e.target.value)} /></label>
                <div className="sm:col-span-4"><button className="btn-primary" disabled={busy}>บันทึกการชำระ</button></div>
              </form>
            )}
            {p.isAdmin && !p.canPay && <p className="mt-4 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">ยังไม่ได้ระบุผู้รับผิดชอบเบอร์นี้ ไปที่ Expense Records เพื่อระบุก่อนบันทึกการชำระ</p>}

            {editable && (
              <div className="mt-5 border-t border-gray-100 pt-4">
                <label className="text-xs text-gray-500">หมายเหตุ (จำเป็นเมื่อยกเว้น)<input className="input mt-1" value={remark} onChange={(e) => setRemark(e.target.value)} /></label>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button className="btn-secondary" disabled={busy} onClick={() => act(() => updateCollectionStatus(p.collectionId, "notified", remark))}>แจ้งแล้ว (Notified)</button>
                  <button className="btn-secondary" disabled={busy} onClick={() => act(() => updateCollectionStatus(p.collectionId, "pending", remark))}>กลับเป็น Pending</button>
                  {p.status !== "waived" && (
                    <button className="btn-danger" disabled={busy} onClick={() => { if (window.confirm("ยกเว้นการเรียกเก็บรายการนี้?")) act(() => updateCollectionStatus(p.collectionId, "waived", remark)); }}>ยกเว้น (Waived)</button>
                  )}
                </div>
              </div>
            )}
            {p.isAdmin && p.status === "waived" && (
              <button className="btn-secondary mt-3" disabled={busy} onClick={() => act(() => updateCollectionStatus(p.collectionId, "pending", remark))}>ยกเลิกการยกเว้น</button>
            )}

            {error && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
            <div className="mt-4 flex justify-end"><button className="btn-secondary" onClick={() => setOpen(false)}>ปิด</button></div>
          </div>
        </div>
      )}
    </>
  );
}
