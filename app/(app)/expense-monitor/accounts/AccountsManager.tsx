"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { saveCustomerAccount, setCustomerAccountActive } from "@/lib/actions/mobile-expense";

interface Account { customer_code: string; channel: string; account_name: string | null; is_active: boolean; updated_by: string | null; updated_at: string; invoices: number }

export default function AccountsManager({ accounts, channels }: { accounts: Account[]; channels: string[] }) {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [channel, setChannel] = useState(channels[0] ?? "");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = await saveCustomerAccount({ customerCode: code, channel, accountName: name });
    setBusy(false);
    if (!res.ok) return setError(res.error);
    setCode("");
    setName("");
    router.refresh();
  }

  async function toggle(a: Account) {
    if (!window.confirm(a.is_active ? `ปิดใช้งานรหัสลูกค้า ${a.customer_code}? ใบแจ้งหนี้ใหม่ของรหัสนี้จะนำเข้าไม่ได้จนกว่าจะเปิดใช้งาน` : `เปิดใช้งานรหัสลูกค้า ${a.customer_code}?`)) return;
    const res = await setCustomerAccountActive(a.customer_code, !a.is_active);
    if (!res.ok) return setError(res.error);
    router.refresh();
  }

  return (
    <div>
      <form onSubmit={save} className="mb-6 rounded-xl border border-gray-200 bg-white p-5">
        <h2 className="mb-4 text-sm font-semibold text-gray-700">เพิ่มหรือแก้ไขรหัสลูกค้า</h2>
        <div className="grid gap-4 sm:grid-cols-4">
          <label className="text-xs text-gray-500">
            รหัสลูกค้า (จากใบแจ้งหนี้)
            <input className="input mt-1" inputMode="numeric" value={code} onChange={(e) => setCode(e.target.value)} placeholder="เช่น 23889422" required />
          </label>
          <label className="text-xs text-gray-500">
            ช่องทาง
            <select className="input mt-1" value={channel} onChange={(e) => setChannel(e.target.value)}>
              {channels.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </label>
          <label className="text-xs text-gray-500 sm:col-span-2">
            ชื่อเรียก (ไม่บังคับ)
            <input className="input mt-1" value={name} onChange={(e) => setName(e.target.value)} />
          </label>
        </div>
        <p className="mt-3 text-xs text-gray-400">ถ้ารหัสนี้มีอยู่แล้ว ระบบจะแก้ช่องทางให้ มีผลกับใบแจ้งหนี้ที่นำเข้าหลังจากนี้เท่านั้น ข้อมูลที่นำเข้าแล้วเก็บช่องทางเดิมไว้</p>
        {error && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <div className="mt-4"><button className="btn-primary" disabled={busy}>{busy ? "กำลังบันทึก…" : "บันทึก"}</button></div>
      </form>

      <div className="table-wrap">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[700px] text-sm">
            <thead className="border-b border-gray-200 bg-gray-50">
              <tr className="text-left text-xs font-semibold text-gray-500">
                <th className="px-5 py-3">รหัสลูกค้า</th><th className="px-5 py-3">ช่องทาง</th><th className="px-5 py-3">ชื่อเรียก</th>
                <th className="px-5 py-3 text-right">ใบแจ้งหนี้ที่นำเข้า</th><th className="px-5 py-3">สถานะ</th><th className="px-5 py-3" />
              </tr>
            </thead>
            <tbody>
              {accounts.length === 0 && <tr><td colSpan={6} className="px-5 py-10 text-center text-gray-400">ยังไม่มีรหัสลูกค้า</td></tr>}
              {accounts.map((a) => (
                <tr key={a.customer_code} className="border-b border-gray-50 last:border-0">
                  <td className="px-5 py-3 font-medium text-gray-900">{a.customer_code}</td>
                  <td className="px-5 py-3">{a.channel}</td>
                  <td className="px-5 py-3 text-gray-600">{a.account_name ?? "-"}</td>
                  <td className="px-5 py-3 text-right">{a.invoices}</td>
                  <td className="px-5 py-3"><span className={`rounded-full px-2 py-0.5 text-xs font-medium ${a.is_active ? "bg-green-50 text-green-700" : "bg-gray-100 text-gray-500"}`}>{a.is_active ? "ใช้งาน" : "ปิดใช้งาน"}</span></td>
                  <td className="px-5 py-3 text-right">
                    <button className="btn-outline mr-2" onClick={() => { setCode(a.customer_code); setChannel(a.channel); setName(a.account_name ?? ""); window.scrollTo({ top: 0, behavior: "smooth" }); }}>แก้ไข</button>
                    <button className="btn-danger" onClick={() => toggle(a)}>{a.is_active ? "ปิดใช้งาน" : "เปิดใช้งาน"}</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
