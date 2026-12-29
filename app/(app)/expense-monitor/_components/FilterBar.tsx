"use client";

import { useRouter, usePathname } from "next/navigation";
import { useState } from "react";
import { MONTHS_TH } from "@/lib/mobile-expense/format";

interface Props {
  years: number[];
  departments: { id: number; name: string }[];
  channels?: string[];
  current: Record<string, string>;
  /** Which optional controls to show */
  show?: { search?: boolean; match?: boolean; over?: boolean; collection?: boolean };
}

const COLLECTION_OPTIONS = [
  ["pending", "Pending"], ["notified", "Notified"], ["partially_paid", "Partially Paid"], ["paid", "Paid"], ["waived", "Waived"],
];

/** URL-driven filters: every change rewrites the query string and resets to page 1. */
export default function FilterBar({ years, departments, channels = [], current, show = {} }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const [q, setQ] = useState(current.q ?? "");

  function go(patch: Record<string, string>) {
    const next = { ...current, ...patch, page: "1" };
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(next)) if (v) params.set(k, v);
    const qs = params.toString();
    router.push(qs ? `${pathname}?${qs}` : pathname);
  }

  const select = "input !w-auto min-w-[8rem]";
  return (
    <div className="mb-4 flex flex-wrap items-end gap-3 rounded-xl border border-gray-200 bg-white p-4">
      <label className="text-xs text-gray-500">
        ปี
        <select className={`${select} mt-1 block`} value={current.year ?? ""} onChange={(e) => go({ year: e.target.value })}>
          <option value="">ทั้งหมด</option>
          {years.map((y) => <option key={y} value={y}>{y}</option>)}
        </select>
      </label>
      <label className="text-xs text-gray-500">
        เดือน
        <select className={`${select} mt-1 block`} value={current.month ?? ""} onChange={(e) => go({ month: e.target.value })}>
          <option value="">ทั้งหมด</option>
          {MONTHS_TH.slice(1).map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
        </select>
      </label>
      <label className="text-xs text-gray-500">
        ภาค
        <select className={`${select} mt-1 block`} value={current.department ?? ""} onChange={(e) => go({ department: e.target.value })}>
          <option value="">ทั้งหมด</option>
          {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
      </label>
      {channels.length > 0 && (
        <label className="text-xs text-gray-500">
          ช่องทาง
          <select className={`${select} mt-1 block`} value={current.channel ?? ""} onChange={(e) => go({ channel: e.target.value })}>
            <option value="">ทั้งหมด</option>
            {channels.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </label>
      )}
      {show.match && (
        <label className="text-xs text-gray-500">
          การจับคู่
          <select className={`${select} mt-1 block`} value={current.match ?? ""} onChange={(e) => go({ match: e.target.value })}>
            <option value="">ทั้งหมด</option>
            <option value="matched">Matched</option>
            <option value="needs_review">Needs Review</option>
            <option value="unmatched">Unmatched</option>
          </select>
        </label>
      )}
      {show.collection && (
        <label className="text-xs text-gray-500">
          สถานะการเก็บเงิน
          <select className={`${select} mt-1 block`} value={current.collection ?? ""} onChange={(e) => go({ collection: e.target.value })}>
            <option value="">ทั้งหมด</option>
            {COLLECTION_OPTIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
      )}
      {show.over && (
        <label className="flex items-center gap-2 pb-2.5 text-sm text-gray-700">
          <input type="checkbox" checked={current.over === "1"} onChange={(e) => go({ over: e.target.checked ? "1" : "" })} />
          เฉพาะเกินวงเงิน
        </label>
      )}
      {show.search && (
        <form
          className="flex flex-1 items-end gap-2"
          onSubmit={(e) => { e.preventDefault(); go({ q: q.trim() }); }}
        >
          <label className="min-w-[12rem] flex-1 text-xs text-gray-500">
            ค้นหา (เบอร์ / ชื่อ / ภาค)
            <input className="input mt-1" value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหา" />
          </label>
          <button type="submit" className="btn-primary">ค้นหา</button>
        </form>
      )}
      <button type="button" className="btn-secondary" onClick={() => { setQ(""); router.push(pathname); }}>ล้างตัวกรอง</button>
    </div>
  );
}
