"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { resolveMatch, searchEmployees } from "@/lib/actions/mobile-expense";

type Emp = { id: number; code: string; name: string; department: string | null };

export default function ResolveMatchButton({ expenseId, phone, note }: { expenseId: number; phone: string; note: string | null }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [term, setTerm] = useState("");
  const [results, setResults] = useState<Emp[]>([]);
  const [chosen, setChosen] = useState<Emp | null>(null);
  const [remark, setRemark] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function search() {
    setError(null);
    try { setResults(await searchEmployees(term)); } catch { setError("ค้นหาไม่สำเร็จ"); }
  }

  async function save() {
    if (!chosen) return;
    setBusy(true);
    setError(null);
    const res = await resolveMatch(expenseId, chosen.id, remark);
    setBusy(false);
    if (!res.ok) return setError(res.error);
    setOpen(false);
    router.refresh();
  }

  return (
    <>
      <button className="btn-outline" onClick={() => setOpen(true)}>ระบุผู้รับผิดชอบ</button>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-lg rounded-xl bg-white p-5 shadow-xl">
            <h3 className="text-base font-semibold text-gray-900">ระบุผู้รับผิดชอบเบอร์ {phone}</h3>
            {note && <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">{note}</p>}
            <p className="mt-3 text-xs text-gray-500">ระบบจะบันทึกภาคของพนักงาน ณ รอบบิล และเก็บประวัติการแก้ไข เปลี่ยนไม่ได้หากมีการชำระเงินแล้ว</p>
            <div className="mt-3 flex gap-2">
              <input className="input" placeholder="รหัสหรือชื่อพนักงาน" value={term} onChange={(e) => setTerm(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); search(); } }} />
              <button className="btn-secondary" onClick={search}>ค้นหา</button>
            </div>
            <ul className="mt-2 max-h-48 divide-y divide-gray-100 overflow-auto rounded-lg border border-gray-100">
              {results.map((e) => (
                <li key={e.id}>
                  <button className={`w-full px-3 py-2 text-left text-sm hover:bg-gray-50 ${chosen?.id === e.id ? "bg-blue-50" : ""}`} onClick={() => setChosen(e)}>
                    {e.name} <span className="text-xs text-gray-400">{e.department ?? ""}</span>
                  </button>
                </li>
              ))}
              {results.length === 0 && <li className="px-3 py-3 text-center text-xs text-gray-400">ค้นหาพนักงานเพื่อเลือก</li>}
            </ul>
            <label className="mt-3 block text-xs text-gray-500">
              หมายเหตุ (เหตุผลที่เลือก)
              <input className="input mt-1" value={remark} onChange={(e) => setRemark(e.target.value)} />
            </label>
            {error && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
            <div className="mt-4 flex justify-end gap-2">
              <button className="btn-secondary" onClick={() => setOpen(false)}>ยกเลิก</button>
              <button className="btn-primary" disabled={!chosen || busy} onClick={save}>{busy ? "กำลังบันทึก…" : "บันทึก"}</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
