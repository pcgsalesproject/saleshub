"use client";

import { useMemo, useState } from "react";
import type { PreviewRow } from "@/lib/actions/mobile-expense";
import { MATCH_LABEL, money } from "@/lib/mobile-expense/format";
import { formatPhone } from "@/lib/mobile-expense/phone";

const NO_REGION = "__none__";

/** Preview rows with client-side filters (ภาค, การจับคู่, search): the whole invoice is already loaded. */
export default function PreviewTable({ rows }: { rows: PreviewRow[] }) {
  const [region, setRegion] = useState("");
  const [match, setMatch] = useState("");
  const [onlyOver, setOnlyOver] = useState(false);
  const [q, setQ] = useState("");

  const regions = useMemo(
    () => [...new Set(rows.map((r) => r.match.departmentName).filter((v): v is string => Boolean(v)))].sort((a, b) => a.localeCompare(b, "th")),
    [rows],
  );
  const counts = useMemo(() => ({
    matched: rows.filter((r) => r.match.status === "matched").length,
    needs_review: rows.filter((r) => r.match.status === "needs_review").length,
    unmatched: rows.filter((r) => r.match.status === "unmatched").length,
  }), [rows]);

  const needle = q.trim().toLowerCase();
  const shown = rows.filter((r) => {
    if (region === NO_REGION ? r.match.departmentName : region && r.match.departmentName !== region) return false;
    if (match && r.match.status !== match) return false;
    if (onlyOver && Number(r.excess) <= 0) return false;
    if (needle) {
      const hay = `${r.phone} ${formatPhone(r.phone)} ${r.match.employeeName ?? ""}`.toLowerCase();
      if (!hay.includes(needle)) return false;
    }
    return true;
  });

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-end gap-3 rounded-xl border border-gray-200 bg-white p-4">
        <label className="text-xs text-gray-500">
          ภาค
          <select className="input mt-1 block !w-auto min-w-[10rem]" value={region} onChange={(e) => setRegion(e.target.value)}>
            <option value="">ทั้งหมด</option>
            {regions.map((r) => <option key={r} value={r}>{r}</option>)}
            <option value={NO_REGION}>ไม่ระบุภาค</option>
          </select>
        </label>
        <label className="text-xs text-gray-500">
          การจับคู่
          <select className="input mt-1 block !w-auto min-w-[10rem]" value={match} onChange={(e) => setMatch(e.target.value)}>
            <option value="">ทั้งหมด ({rows.length})</option>
            <option value="matched">Matched ({counts.matched})</option>
            <option value="needs_review">Needs Review ({counts.needs_review})</option>
            <option value="unmatched">Unmatched ({counts.unmatched})</option>
          </select>
        </label>
        <label className="flex items-center gap-2 pb-2.5 text-sm text-gray-700">
          <input type="checkbox" checked={onlyOver} onChange={(e) => setOnlyOver(e.target.checked)} />
          เฉพาะเกินวงเงิน
        </label>
        <label className="min-w-[12rem] flex-1 text-xs text-gray-500">
          ค้นหา (เบอร์ / ชื่อ)
          <input className="input mt-1" value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหา" />
        </label>
        <button type="button" className="btn-secondary" onClick={() => { setRegion(""); setMatch(""); setOnlyOver(false); setQ(""); }}>ล้างตัวกรอง</button>
      </div>

      <div className="table-wrap">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[960px] text-sm">
            <thead className="border-b border-gray-200 bg-gray-50">
              <tr className="text-left text-xs font-semibold text-gray-500">
                <th className="px-4 py-3">เบอร์</th>
                <th className="px-4 py-3">หน้า</th>
                <th className="px-4 py-3 text-right">ค่าใช้จ่าย</th>
                <th className="px-4 py-3 text-right">วงเงิน</th>
                <th className="px-4 py-3 text-right">ส่วนเกิน</th>
                <th className="px-4 py-3">พนักงาน</th>
                <th className="px-4 py-3">ภาค (ณ รอบบิล)</th>
                <th className="px-4 py-3">การจับคู่</th>
              </tr>
            </thead>
            <tbody>
              {shown.length === 0 && (
                <tr><td colSpan={8} className="px-4 py-12 text-center text-sm text-gray-400">ไม่พบรายการตามตัวกรอง</td></tr>
              )}
              {shown.map((r) => {
                const m = MATCH_LABEL[r.match.status];
                const over = Number(r.excess) > 0;
                return (
                  <tr key={r.phone} className={`border-b border-gray-50 last:border-0 ${over ? "bg-red-50/40" : ""}`}>
                    <td className="px-4 py-2.5 font-medium text-gray-900">{formatPhone(r.phone)}</td>
                    <td className="px-4 py-2.5 text-gray-500">{r.page}</td>
                    <td className="px-4 py-2.5 text-right">{money(r.amount)}</td>
                    <td className="px-4 py-2.5 text-right text-gray-500">{money(r.allowance)}</td>
                    <td className={`px-4 py-2.5 text-right font-medium ${over ? "text-red-600" : "text-gray-400"}`}>{money(r.excess)}</td>
                    <td className="px-4 py-2.5">{r.match.employeeName ?? <span className="text-gray-400">-</span>}</td>
                    <td className="px-4 py-2.5 text-gray-600">{r.match.departmentName ?? "-"}</td>
                    <td className="px-4 py-2.5">
                      <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${m.chip}`}>{m.label}</span>
                      {r.match.note && <p className="mt-1 max-w-xs text-xs text-gray-500">{r.match.note}</p>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="border-t border-gray-100 px-5 py-3 text-xs text-gray-500">แสดง {shown.length.toLocaleString()} จาก {rows.length.toLocaleString()} เบอร์</p>
      </div>
    </div>
  );
}
