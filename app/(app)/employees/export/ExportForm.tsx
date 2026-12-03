"use client";

import { useState } from "react";
import { EXPORT_COLUMNS } from "@/lib/employee-export";

const box = "rounded-xl border border-gray-200 bg-white p-5";
const select = "rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm";

export default function ExportForm({ departments }: { departments: { id: number; name: string }[] }) {
  const [selected, setSelected] = useState<Set<string>>(
    () => new Set(EXPORT_COLUMNS.filter((c) => c.defaultOn).map((c) => c.key))
  );
  const [department, setDepartment] = useState("");
  const [status, setStatus] = useState("active");

  function toggle(key: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  const allSelected = selected.size === EXPORT_COLUMNS.length;
  const params = new URLSearchParams({
    columns: EXPORT_COLUMNS.filter((c) => selected.has(c.key)).map((c) => c.key).join(","),
    status,
  });
  if (department) params.set("department", department);
  const disabled = selected.size === 0;

  return (
    <div className="space-y-4">
      <section className={box}>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-semibold text-[#102e5a]">
            คอลัมน์ <span className="text-sm font-normal text-gray-500">({selected.size}/{EXPORT_COLUMNS.length})</span>
          </h2>
          <button
            type="button"
            className="text-sm text-blue-700 hover:underline"
            onClick={() => setSelected(allSelected ? new Set() : new Set(EXPORT_COLUMNS.map((c) => c.key)))}
          >
            {allSelected ? "ล้างทั้งหมด" : "เลือกทั้งหมด"}
          </button>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {EXPORT_COLUMNS.map((c) => (
            <label key={c.key} className="flex cursor-pointer items-center gap-2 text-sm text-gray-700">
              <input
                type="checkbox"
                checked={selected.has(c.key)}
                onChange={() => toggle(c.key)}
                className="h-4 w-4 accent-[#102e5a]"
              />
              {c.label}
            </label>
          ))}
        </div>
      </section>

      <section className={`${box} flex flex-wrap items-end gap-4`}>
        <label className="flex flex-col gap-1 text-xs text-gray-500">
          Department
          <select value={department} onChange={(e) => setDepartment(e.target.value)} className={select}>
            <option value="">ทั้งหมด</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>{d.name}</option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs text-gray-500">
          Status
          <select value={status} onChange={(e) => setStatus(e.target.value)} className={select}>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
            <option value="all">ทั้งหมด</option>
          </select>
        </label>
        <a
          href={disabled ? undefined : `/employees/export/csv?${params}`}
          aria-disabled={disabled}
          className={`btn-primary ml-auto ${disabled ? "pointer-events-none opacity-50" : ""}`}
        >
          Export CSV
        </a>
      </section>
    </div>
  );
}
