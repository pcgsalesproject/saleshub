export const MONTHS_TH = ["", "ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];

export function periodLabel(year: number, month: number): string {
  return `${MONTHS_TH[month] ?? month} ${year}`;
}

/** "1905.9" → "1,905.90" (string math is avoided: values are already NUMERIC text from the database). */
export function money(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === "") return "-";
  const n = Number(value);
  if (!Number.isFinite(n)) return "-";
  return n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function dateLabel(value: string | null | undefined): string {
  if (!value) return "-";
  const d = value.slice(0, 10);
  const [y, m, day] = d.split("-");
  return y && m && day ? `${day}/${m}/${y}` : d;
}

export const INVOICE_STATUS: Record<string, { label: string; chip: string }> = {
  uploaded: { label: "อัปโหลดแล้ว", chip: "bg-gray-100 text-gray-700" },
  parsed: { label: "อ่านข้อมูลแล้ว", chip: "bg-blue-50 text-blue-700" },
  validated: { label: "ตรวจสอบผ่าน", chip: "bg-indigo-50 text-indigo-700" },
  imported: { label: "นำเข้าแล้ว", chip: "bg-green-50 text-green-700" },
  failed: { label: "อ่านไม่สำเร็จ", chip: "bg-red-50 text-red-700" },
  voided: { label: "ยกเลิก", chip: "bg-gray-100 text-gray-500" },
};

export const COLLECTION_CHIP: Record<string, string> = {
  pending: "bg-amber-50 text-amber-700",
  notified: "bg-blue-50 text-blue-700",
  partially_paid: "bg-orange-50 text-orange-700",
  paid: "bg-green-50 text-green-700",
  waived: "bg-gray-100 text-gray-600",
};

export const MATCH_LABEL: Record<string, { label: string; chip: string }> = {
  matched: { label: "Matched", chip: "bg-green-50 text-green-700" },
  needs_review: { label: "Needs Review", chip: "bg-amber-50 text-amber-700" },
  unmatched: { label: "Unmatched", chip: "bg-red-50 text-red-700" },
};
