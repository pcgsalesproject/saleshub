"use client";

import Link from "next/link";
import { useMemo, useRef, useState, useTransition } from "react";
import { bulkUpdateEmployees, type BulkEmployeeUpdate } from "@/lib/actions/employees";
import s from "./page.module.css";

export interface Option { id: number; name: string }
/** A sales area belongs to one ภาค (department); department_id is null when it is not assigned to any. */
export interface AreaOption extends Option { department_id: number | null }
export interface BulkEmployee {
  id: number;
  employee_id: string;
  prefix_th: string | null;
  first_name: string;
  last_name: string;
  phone: string | null;
  is_active: boolean;
  sales_area_id: number | null;
  position_id: number | null;
  department_id: number | null;
}

type FieldKey = "sales_area_id" | "position_id" | "phone" | "department_id" | "is_active";
type OptionKey = "sales_area_id" | "position_id" | "department_id";
type Edit = Partial<Pick<BulkEmployee, FieldKey>>;

const FIELDS: { key: FieldKey; label: string; en: string; apply: string }[] = [
  { key: "sales_area_id", label: "เขตการขาย", en: "Sales Area", apply: "เปลี่ยนเขตการขาย" },
  { key: "position_id", label: "ตำแหน่ง", en: "Position", apply: "เปลี่ยนตำแหน่ง" },
  { key: "phone", label: "เบอร์โทรศัพท์", en: "Phone", apply: "เปลี่ยนเบอร์โทรศัพท์" },
  { key: "department_id", label: "ภาค", en: "Region", apply: "เปลี่ยนภาค" },
  { key: "is_active", label: "สถานะ", en: "Status", apply: "เปลี่ยนสถานะ" },
];

const todayBangkok = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Bangkok" }).format(new Date());
type SortKey = "employee_id" | "name" | FieldKey;
const collator = new Intl.Collator("th", { numeric: true });
const norm = (v: string | null | undefined) => (v ?? "").trim();
const fullName = (e: BulkEmployee) => [e.prefix_th, e.first_name, e.last_name].filter(Boolean).join(" ");

function Icon({ d, className = "w-5 h-5" }: { d: string; className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" d={d} />
    </svg>
  );
}
const ICONS = {
  users: "M17 20h5v-2a4 4 0 00-5-3.87M9 20H4v-2a4 4 0 015-3.87m6-4a4 4 0 11-8 0 4 4 0 018 0zm6 4a2 2 0 100-4 2 2 0 000 4zm-12 0a2 2 0 100-4 2 2 0 000 4z",
  edit: "M16.862 4.487l1.687-1.688a1.875 1.875 0 112.652 2.652L10.582 16.07a4.5 4.5 0 01-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 011.13-1.897l8.932-8.931z",
  check: "M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z",
  search: "M21 21l-4.35-4.35M17 11A6 6 0 115 11a6 6 0 0112 0z",
  reset: "M16.023 9.348h4.992V4.356M2.985 19.644v-4.992h4.992m-4.993 0l3.181 3.183a8.25 8.25 0 0013.803-3.7M4.031 9.865a8.25 8.25 0 0113.803-3.7l3.181 3.182",
  layers: "M6.429 9.75L2.25 12l4.179 2.25m0-4.5l5.571 3 5.571-3m-11.142 0L2.25 7.5 12 2.25l9.75 5.25-4.179 2.25m0 0L21.75 12l-4.179 2.25m0 0l4.179 2.25L12 21.75 2.25 16.5l4.179-2.25m11.142 0l-5.571 3-5.571-3",
  chevron: "M19 9l-7 7-7-7",
  upload: "M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5m-13.5-9L12 3m0 0l4.5 4.5M12 3v13.5",
  download: "M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5M16.5 12L12 16.5m0 0L7.5 12m4.5 4.5V3",
  phone: "M2.25 6.75c0 8.284 6.716 15 15 15h2.25a2.25 2.25 0 002.25-2.25v-1.372c0-.516-.351-.966-.852-1.091l-4.423-1.106c-.44-.11-.902.055-1.173.417l-.97 1.293c-.282.376-.769.542-1.21.38a12.035 12.035 0 01-7.143-7.143c-.162-.441.004-.928.38-1.21l1.293-.97c.363-.271.527-.734.417-1.173L6.963 3.102a1.125 1.125 0 00-1.091-.852H4.5A2.25 2.25 0 002.25 4.5v2.25z",
  pin: "M15 10.5a3 3 0 11-6 0 3 3 0 016 0zM19.5 10.5c0 7.142-7.5 11.25-7.5 11.25S4.5 17.642 4.5 10.5a7.5 7.5 0 1115 0z",
  badge: "M15 9h3.75M15 12h3.75M15 15h3.75M4.5 19.5h15a2.25 2.25 0 002.25-2.25V6.75A2.25 2.25 0 0019.5 4.5h-15a2.25 2.25 0 00-2.25 2.25v10.5A2.25 2.25 0 004.5 19.5zm6-10.125a1.875 1.875 0 11-3.75 0 1.875 1.875 0 013.75 0zm1.294 6.336a6.721 6.721 0 01-3.17.789 6.721 6.721 0 01-3.168-.789 3.376 3.376 0 016.338 0z",
  building: "M3.75 21h16.5M4.5 3h15M5.25 3v18m13.5-18v18M9 6.75h1.5m-1.5 3h1.5m-1.5 3h1.5m3-6H15m-1.5 3H15m-1.5 3H15M9 21v-3.375c0-.621.504-1.125 1.125-1.125h3.75c.621 0 1.125.504 1.125 1.125V21",
  toggle: "M5.636 5.636a9 9 0 1012.728 0M12 3v9",
};
const FIELD_ICON: Record<FieldKey, string> = {
  sales_area_id: ICONS.pin, position_id: ICONS.badge, phone: ICONS.phone, department_id: ICONS.building, is_active: ICONS.toggle,
};

export default function BulkEmployeeUpdate({
  employees, areas, positions, departments,
}: { employees: BulkEmployee[]; areas: AreaOption[]; positions: Option[]; departments: Option[] }) {
  const [enabled, setEnabled] = useState<Set<FieldKey>>(new Set(["sales_area_id", "position_id", "phone"]));
  const [edits, setEdits] = useState<Record<number, Edit>>({});
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [search, setSearch] = useState("");
  const [fArea, setFArea] = useState("");
  const [fPos, setFPos] = useState("");
  const [fDept, setFDept] = useState("");
  const [sort, setSort] = useState<{ key: SortKey; dir: "asc" | "desc" }>({ key: "employee_id", dir: "asc" });
  const [menuOpen, setMenuOpen] = useState(false);
  const [dialog, setDialog] = useState<FieldKey[] | null>(null);
  const [dialogValues, setDialogValues] = useState<Edit>({});
  const [message, setMessage] = useState<{ type: "ok" | "error"; text: string } | null>(null);
  const [effectiveDate, setEffectiveDate] = useState(todayBangkok);
  const [pending, startTransition] = useTransition();
  const fileRef = useRef<HTMLInputElement>(null);

  // With a ภาค selected, the เขตการขาย filter lists only that ภาค's areas. A ภาค with no areas has nothing to pick,
  // so the employees of the whole ภาค are shown.
  const areaFilterOptions = useMemo(
    () => (fDept ? areas.filter((a) => a.department_id === Number(fDept)) : areas),
    [areas, fDept],
  );
  const optionsFor: Record<OptionKey, Option[]> = {
    sales_area_id: areas, position_id: positions, department_id: departments,
  };
  const nameOf = (list: Option[], id: number | null) => list.find((o) => o.id === id)?.name ?? "";

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    // Sort on the saved values (not pending edits) so rows don't jump around while editing.
    const sortValue = (e: BulkEmployee): string => {
      switch (sort.key) {
        case "employee_id": return e.employee_id;
        case "name": return `${e.first_name} ${e.last_name}`;
        case "sales_area_id": return nameOf(areas, e.sales_area_id);
        case "position_id": return nameOf(positions, e.position_id);
        case "department_id": return nameOf(departments, e.department_id);
        case "phone": return norm(e.phone);
        case "is_active": return e.is_active ? "0" : "1";
      }
    };
    const list = employees.filter((e) => {
      if (q && !`${e.employee_id} ${e.first_name} ${e.last_name}`.toLowerCase().includes(q)) return false;
      if (fArea && String(e.sales_area_id ?? "") !== fArea) return false;
      if (fPos && String(e.position_id ?? "") !== fPos) return false;
      if (fDept && String(e.department_id ?? "") !== fDept) return false;
      if (!e.is_active) return false; // only active employees are listed
      return true;
    });
    const sign = sort.dir === "asc" ? 1 : -1;
    return list.sort((a, b) => {
      const x = sortValue(a), y = sortValue(b);
      // Blank values always sink to the bottom, whichever direction is chosen.
      if (!x && y) return 1;
      if (x && !y) return -1;
      return sign * collator.compare(x, y) || collator.compare(a.employee_id, b.employee_id);
    });
  }, [employees, search, fArea, fPos, fDept, sort, areas, positions, departments]);

  const byId = useMemo(() => new Map(employees.map((e) => [e.id, e])), [employees]);

  function valueOf<K extends FieldKey>(e: BulkEmployee, key: K): BulkEmployee[K] {
    const edit = edits[e.id];
    return (edit && key in edit ? edit[key] : e[key]) as BulkEmployee[K];
  }
  const isDirty = (e: BulkEmployee, key: FieldKey) => {
    const edit = edits[e.id];
    if (!edit || !(key in edit)) return false;
    return key === "phone" ? norm(edit.phone) !== norm(e.phone) : edit[key] !== e[key];
  };

  const changedRows = useMemo(() => {
    const out: BulkEmployeeUpdate[] = [];
    for (const [idStr, edit] of Object.entries(edits)) {
      const e = byId.get(Number(idStr));
      if (!e) continue;
      const u: BulkEmployeeUpdate = { id: e.id };
      let dirty = false;
      for (const key of Object.keys(edit) as FieldKey[]) {
        if (!enabled.has(key)) continue;
        if (key === "phone") {
          if (norm(edit.phone) !== norm(e.phone)) { u.phone = norm(edit.phone) || null; dirty = true; }
        } else if (edit[key] !== e[key]) {
          (u as unknown as Record<string, unknown>)[key] = edit[key];
          dirty = true;
        }
      }
      if (dirty) out.push(u);
    }
    return out;
  }, [edits, enabled, byId]);

  const visibleIds = filtered.map((e) => e.id);
  const allVisibleSelected = visibleIds.length > 0 && visibleIds.every((id) => selected.has(id));
  const selectedCount = selected.size;

  function toggleField(key: FieldKey) {
    setEnabled((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });
  }
  // Unticking a row discards its pending edits, so nothing unselected can be saved by accident.
  function discardEdits(ids: number[]) {
    setEdits((prev) => {
      const next = { ...prev };
      ids.forEach((id) => delete next[id]);
      return next;
    });
  }
  function toggleAll() {
    if (allVisibleSelected) discardEdits(visibleIds);
    setSelected((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) visibleIds.forEach((id) => next.delete(id)); else visibleIds.forEach((id) => next.add(id));
      return next;
    });
  }
  function toggleRow(id: number) {
    if (selected.has(id)) discardEdits([id]);
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }
  function setEdit(id: number, patch: Edit) {
    setEdits((prev) => ({ ...prev, [id]: { ...prev[id], ...patch } }));
  }
  function toggleSort(key: SortKey) {
    setSort((prev) => (prev.key === key ? { key, dir: prev.dir === "asc" ? "desc" : "asc" } : { key, dir: "asc" }));
  }
  function sortHeader(key: SortKey, label: string) {
    const active = sort.key === key;
    return (
      <th key={key} aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}>
        <button type="button" className={s.sortBtn} onClick={() => toggleSort(key)}>
          {label}<span className={active ? s.sortOn : s.sortOff}>{active ? (sort.dir === "asc" ? "▲" : "▼") : "↕"}</span>
        </button>
      </th>
    );
  }
  function resetFilters() {
    setSearch(""); setFArea(""); setFPos(""); setFDept("");
  }

  function openDialog(keys: FieldKey[]) {
    setMenuOpen(false);
    setMessage(null);
    if (selectedCount === 0) {
      setMessage({ type: "error", text: "กรุณาเลือกพนักงานอย่างน้อย 1 รายการก่อน" });
      return;
    }
    setDialogValues({});
    setDialog(keys);
  }
  function setDialogValue(key: FieldKey, value: number | string | boolean | undefined) {
    setDialogValues((prev) => {
      const next: Record<string, unknown> = { ...prev };
      if (value === undefined || value === "") delete next[key]; else next[key] = value;
      return next as Edit;
    });
  }
  function applyDialog() {
    if (!dialog) return;
    const patch = dialogValues;
    const keys = Object.keys(patch) as FieldKey[];
    if (keys.length === 0) { setDialog(null); return; }
    setEnabled((prev) => new Set([...prev, ...keys]));
    setEdits((prev) => {
      const next = { ...prev };
      selected.forEach((id) => { next[id] = { ...next[id], ...patch }; });
      return next;
    });
    setDialog(null);
  }

  function save() {
    setMessage(null);
    if (!effectiveDate) { setMessage({ type: "error", text: "กรุณาระบุวันที่มีผล" }); return; }
    startTransition(async () => {
      const res = await bulkUpdateEmployees(changedRows, effectiveDate);
      if (res.ok) {
        setEdits({});
        setSelected(new Set());
        setMessage({ type: "ok", text: `บันทึกข้อมูลพนักงาน ${res.updated.toLocaleString()} รายการเรียบร้อย` });
      } else {
        setMessage({ type: "error", text: res.error });
      }
    });
  }

  // ── Excel (CSV) export / import ───────────────────────────────
  function exportCsv() {
    const header = ["รหัสพนักงาน", "ชื่อ-นามสกุล", "เขตการขาย", "ตำแหน่ง", "ภาค", "เบอร์โทรศัพท์", "สถานะ"];
    const rows = filtered.map((e) => [
      e.employee_id, fullName(e),
      nameOf(areas, valueOf(e, "sales_area_id")), nameOf(positions, valueOf(e, "position_id")),
      nameOf(departments, valueOf(e, "department_id")), norm(valueOf(e, "phone")),
      valueOf(e, "is_active") ? "ใช้งาน" : "ไม่ใช้งาน",
    ]);
    const csv = [header, ...rows].map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url; a.download = "employees-bulk-update.csv"; a.click();
    URL.revokeObjectURL(url);
  }

  function parseCsv(text: string): string[][] {
    const rows: string[][] = [];
    let row: string[] = [], cell = "", quoted = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (quoted) {
        if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
        else if (ch === '"') quoted = false;
        else cell += ch;
      } else if (ch === '"') quoted = true;
      else if (ch === ",") { row.push(cell); cell = ""; }
      else if (ch === "\n" || ch === "\r") {
        if (ch === "\r" && text[i + 1] === "\n") i++;
        row.push(cell); cell = "";
        if (row.some((c) => c.trim())) rows.push(row);
        row = [];
      } else cell += ch;
    }
    row.push(cell);
    if (row.some((c) => c.trim())) rows.push(row);
    return rows;
  }

  async function importCsv(file: File) {
    setMessage(null);
    const rows = parseCsv((await file.text()).replace(/^﻿/, ""));
    if (rows.length < 2) { setMessage({ type: "error", text: "ไม่พบข้อมูลในไฟล์" }); return; }
    const head = rows[0].map((h) => h.trim());
    const col = (names: string[]) => head.findIndex((h) => names.includes(h));
    const cId = col(["รหัสพนักงาน", "employee_id"]);
    if (cId < 0) { setMessage({ type: "error", text: "ไม่พบคอลัมน์ “รหัสพนักงาน” ในไฟล์" }); return; }
    const cols: Record<FieldKey, number> = {
      sales_area_id: col(["เขตการขาย", "sales_area"]), position_id: col(["ตำแหน่ง", "position"]),
      department_id: col(["ภาค", "แผนก", "department"]), phone: col(["เบอร์โทรศัพท์", "phone"]), is_active: col(["สถานะ", "status"]),
    };
    const byCode = new Map(employees.map((e) => [e.employee_id.trim(), e]));

    const nextEdits: Record<number, Edit> = {};
    const usedFields = new Set<FieldKey>();
    let matched = 0, skipped = 0;
    for (const r of rows.slice(1)) {
      const emp = byCode.get((r[cId] ?? "").trim());
      if (!emp) { skipped++; continue; }
      matched++;
      const edit: Record<string, unknown> = {};
      for (const key of Object.keys(cols) as FieldKey[]) {
        const idx = cols[key];
        if (idx < 0) continue;
        const raw = (r[idx] ?? "").trim();
        if (key === "phone") { edit.phone = raw || null; usedFields.add(key); }
        else if (key === "is_active") {
          if (raw) { edit.is_active = !/^(ไม่ใช้งาน|inactive|false|0)$/i.test(raw); usedFields.add(key); }
        } else if (raw) {
          const opt = optionsFor[key].find((o) => o.name.trim() === raw);
          if (opt) { edit[key] = opt.id; usedFields.add(key); } else skipped++;
        }
      }
      nextEdits[emp.id] = { ...nextEdits[emp.id], ...(edit as Edit) };
    }
    setEdits((prev) => {
      const merged = { ...prev };
      for (const [id, e] of Object.entries(nextEdits)) merged[Number(id)] = { ...merged[Number(id)], ...e };
      return merged;
    });
    setSelected((prev) => new Set([...prev, ...Object.keys(nextEdits).map(Number)]));
    setEnabled((prev) => new Set([...prev, ...usedFields]));
    setMessage({ type: "ok", text: `นำเข้าข้อมูลสำเร็จ ${matched.toLocaleString()} รายการ${skipped ? ` (ข้ามข้อมูลที่ไม่ตรง ${skipped.toLocaleString()} จุด)` : ""} — ตรวจสอบแล้วกดบันทึก` });
  }

  const enabledFields = FIELDS.filter((f) => enabled.has(f.key));

  function renderCell(e: BulkEmployee, key: FieldKey) {
    const cls = `${s.cellInput} ${isDirty(e, key) ? s.dirty : ""}`;
    const locked = !selected.has(e.id);
    if (key === "phone") {
      return <input className={cls} value={valueOf(e, "phone") ?? ""} onChange={(ev) => setEdit(e.id, { phone: ev.target.value })} inputMode="tel" disabled={locked} title={locked ? "ติ๊กเลือกพนักงานก่อนจึงจะแก้ไขได้" : undefined} />;
    }
    if (key === "is_active") {
      return (
        <select className={cls} disabled={locked} title={locked ? "ติ๊กเลือกพนักงานก่อนจึงจะแก้ไขได้" : undefined} value={valueOf(e, "is_active") ? "1" : "0"} onChange={(ev) => setEdit(e.id, { is_active: ev.target.value === "1" })}>
          <option value="1">ใช้งาน</option>
          <option value="0">ไม่ใช้งาน</option>
        </select>
      );
    }
    return (
      <select className={cls} disabled={locked} title={locked ? "ติ๊กเลือกพนักงานก่อนจึงจะแก้ไขได้" : undefined} value={valueOf(e, key) ?? ""} onChange={(ev) => setEdit(e.id, { [key]: ev.target.value ? Number(ev.target.value) : null })}>
        <option value="">—</option>
        {optionsFor[key].map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
      </select>
    );
  }

  return (
    <div>
      <nav className={s.breadcrumb}>
        <Link href="/employees/information">Employees</Link><span>›</span><strong>Bulk Employee Update</strong>
      </nav>

      <div className={s.top}>
        <div className={s.titleBlock}>
          <div className={s.titleIcon}><Icon d={ICONS.users} className="w-8 h-8" /></div>
          <div>
            <h1 className={s.title}>Bulk Employee Update</h1>
            <p className={s.subtitle}>แก้ไขข้อมูลพนักงานหลายรายการพร้อมกัน เช่น เขตการขาย ตำแหน่ง เบอร์โทรศัพท์ และข้อมูลที่เกี่ยวข้อง</p>
          </div>
        </div>
        <div className={s.stats}>
          {[
            { icon: ICONS.users, tone: s.toneBlue, value: employees.length, label: "พนักงานทั้งหมด" },
            { icon: ICONS.edit, tone: s.toneBlue, value: selectedCount, label: "กำลังแก้ไข" },
            { icon: ICONS.check, tone: s.toneGreen, value: changedRows.length, label: "พร้อมบันทึก" },
          ].map((st) => (
            <div key={st.label} className={s.stat}>
              <div className={`${s.statIcon} ${st.tone}`}><Icon d={st.icon} /></div>
              <div><div className={s.statValue}>{st.value.toLocaleString()}</div><div className={s.statLabel}>{st.label}</div></div>
            </div>
          ))}
        </div>
      </div>

      <section className={s.section}>
        <h2 className={s.sectionTitle}>1. เลือกข้อมูลที่ต้องการแก้ไข <span>(เลือกได้หลายรายการ)</span></h2>
        <div className={s.fieldBox}>
          {FIELDS.map((f) => (
            <label key={f.key} className={s.check}>
              <input type="checkbox" checked={enabled.has(f.key)} onChange={() => toggleField(f.key)} />
              <span>{f.label} ({f.en})</span>
            </label>
          ))}
        </div>
      </section>

      <section className={s.section}>
        <h2 className={s.sectionTitle}>2. ค้นหาและเลือกพนักงาน</h2>
        <div className={s.filters}>
          <div className={s.searchWrap}>
            <span className={s.searchIcon}><Icon d={ICONS.search} className="w-4 h-4" /></span>
            <input className={s.searchInput} placeholder="ค้นหา รหัสพนักงาน, ชื่อ-นามสกุล" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <label className={s.filterSelect}><span>เขตการขาย</span>
            <select value={fArea} onChange={(e) => setFArea(e.target.value)} disabled={Boolean(fDept) && areaFilterOptions.length === 0}>
              <option value="">{fDept && areaFilterOptions.length === 0 ? "ภาคนี้ไม่มีเขตการขาย" : "ทั้งหมด"}</option>
              {areaFilterOptions.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select></label>
          <label className={s.filterSelect}><span>ตำแหน่ง</span>
            <select value={fPos} onChange={(e) => setFPos(e.target.value)}>
              <option value="">ทั้งหมด</option>{positions.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select></label>
          <label className={s.filterSelect}><span>ภาค</span>
            <select value={fDept} onChange={(e) => {
              const next = e.target.value;
              setFDept(next);
              // Drop an area filter that does not belong to the newly chosen ภาค.
              if (fArea && next && areas.find((a) => String(a.id) === fArea)?.department_id !== Number(next)) setFArea("");
            }}>
              <option value="">ทั้งหมด</option>{departments.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select></label>
          <button type="button" className={s.resetBtn} onClick={resetFilters}><Icon d={ICONS.reset} className="w-4 h-4" />รีเซ็ตตัวกรอง</button>
        </div>

        <div className={s.toolbar}>
          <label className={s.selectedInfo}>
            <input type="checkbox" checked={allVisibleSelected} onChange={toggleAll} />
            <strong>เลือกแล้ว {selectedCount.toLocaleString()} รายการ</strong>
            <span>| จากทั้งหมด {filtered.length.toLocaleString()} รายการ</span>
          </label>

          <div className={s.menuWrap}>
            <button type="button" className={s.applyBtn} onClick={() => setMenuOpen((o) => !o)} aria-expanded={menuOpen}>
              <Icon d={ICONS.layers} className="w-4 h-4" />Bulk Apply<Icon d={ICONS.chevron} className="w-4 h-4" />
            </button>
            {menuOpen && (
              <>
                <div className={s.backdrop} onClick={() => setMenuOpen(false)} />
                <div className={s.menu} role="menu">
                  {(["sales_area_id", "position_id", "phone"] as FieldKey[]).map((key) => {
                    const f = FIELDS.find((x) => x.key === key)!;
                    return (
                      <button key={key} type="button" role="menuitem" className={s.menuItem} onClick={() => openDialog([key])}>
                        <Icon d={FIELD_ICON[key]} className="w-4 h-4" />{f.apply}
                      </button>
                    );
                  })}
                  <button type="button" role="menuitem" className={s.menuItem} onClick={() => openDialog(FIELDS.map((f) => f.key))}>
                    <Icon d={ICONS.layers} className="w-4 h-4" />เปลี่ยนหลายรายการพร้อมกัน
                  </button>
                </div>
              </>
            )}
          </div>

          <div className={s.toolbarRight}>
            <input ref={fileRef} type="file" accept=".csv,text/csv" hidden
              onChange={(e) => { const f = e.target.files?.[0]; if (f) importCsv(f); e.target.value = ""; }} />
            <button type="button" className={s.outlineBtn} onClick={() => fileRef.current?.click()}><Icon d={ICONS.upload} className="w-4 h-4" />นำเข้าจาก Excel</button>
            <button type="button" className={s.outlineBtn} onClick={exportCsv}><Icon d={ICONS.download} className="w-4 h-4" />ส่งออก Excel</button>
          </div>
        </div>

        {message && <div className={`${s.message} ${message.type === "ok" ? s.messageOk : s.messageError}`} role="status">{message.text}</div>}

        <div className={s.tableWrap}>
          <table className={s.table}>
            <thead>
              <tr>
                <th className={s.colCheck}><input type="checkbox" checked={allVisibleSelected} onChange={toggleAll} aria-label="เลือกทั้งหมด" /></th>
                {sortHeader("employee_id", "รหัสพนักงาน")}
                {sortHeader("name", "ชื่อ-นามสกุล")}
                {enabledFields.map((f) => sortHeader(f.key, f.label))}
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 && (
                <tr><td colSpan={3 + enabledFields.length} className={s.empty}>ไม่พบข้อมูลพนักงาน</td></tr>
              )}
              {filtered.map((e) => (
                <tr key={e.id} className={selected.has(e.id) ? s.rowSelected : undefined}>
                  <td className={s.colCheck}><input type="checkbox" checked={selected.has(e.id)} onChange={() => toggleRow(e.id)} aria-label={`เลือก ${fullName(e)}`} /></td>
                  <td>{e.employee_id}</td>
                  <td>{fullName(e)}</td>
                  {enabledFields.map((f) => <td key={f.key}>{renderCell(e, f.key)}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className={s.footer}>
          <label className={s.effectiveDate}>
            <span>วันที่มีผล</span>
            <input type="date" value={effectiveDate} onChange={(ev) => setEffectiveDate(ev.target.value)} required />
          </label>
          <button type="button" className="btn-secondary" disabled={Object.keys(edits).length === 0 || pending} onClick={() => { setEdits({}); setMessage(null); }}>ยกเลิกการแก้ไข</button>
          <button type="button" className="btn-primary" disabled={changedRows.length === 0 || pending} onClick={save}>
            {pending ? "กำลังบันทึก…" : `บันทึก ${changedRows.length.toLocaleString()} รายการ`}
          </button>
        </div>
      </section>

      {dialog && (
        <div className={s.modalBackdrop} onClick={() => setDialog(null)}>
          <div className={s.modal} role="dialog" aria-modal="true" onClick={(ev) => ev.stopPropagation()}>
            <h3 className={s.modalTitle}>{dialog.length === 1 ? FIELDS.find((f) => f.key === dialog[0])!.apply : "เปลี่ยนหลายรายการพร้อมกัน"}</h3>
            <p className={s.modalSub}>ใช้กับพนักงานที่เลือก {selectedCount.toLocaleString()} รายการ (เว้นว่างไว้ = ไม่เปลี่ยน)</p>
            <div className={s.modalBody}>
              {dialog.map((key) => {
                const f = FIELDS.find((x) => x.key === key)!;
                return (
                  <label key={key} className={s.modalField}>
                    <span>{f.label}</span>
                    {key === "phone" ? (
                      <input className={s.modalInput} inputMode="tel" onChange={(ev) => setDialogValue(key, ev.target.value)} />
                    ) : key === "is_active" ? (
                      <select className={s.modalInput} defaultValue="" onChange={(ev) => setDialogValue(key, ev.target.value ? ev.target.value === "1" : undefined)}>
                        <option value="">— ไม่เปลี่ยน —</option><option value="1">ใช้งาน</option><option value="0">ไม่ใช้งาน</option>
                      </select>
                    ) : (
                      <select className={s.modalInput} defaultValue="" onChange={(ev) => setDialogValue(key, ev.target.value ? Number(ev.target.value) : undefined)}>
                        <option value="">— ไม่เปลี่ยน —</option>
                        {optionsFor[key].map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                      </select>
                    )}
                  </label>
                );
              })}
            </div>
            <div className={s.modalActions}>
              <button type="button" className="btn-secondary" onClick={() => setDialog(null)}>ยกเลิก</button>
              <button type="button" className="btn-primary" onClick={applyDialog}>นำไปใช้</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
