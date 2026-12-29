import { normalizePhone } from "./phone";
import { centsToDecimal, toCents } from "./money";

export interface ParsedRow {
  phoneRaw: string;
  phone: string;          // normalized digits
  page: number;           // page of the invoice that holds this number's details
  amountCents: number;    // before VAT
  amount: string;         // "1905.93"
}

export interface InvoiceHeader {
  customerCode: string | null;   // "รหัสลูกค้า" (same every month)
  invoiceNo: string | null;      // "เลขที่ใบแจ้งฯ" (unique per invoice)
  billingMonth: number | null;
  billingYear: number | null;    // Gregorian
  cutoffDate: string | null;     // "วันตัดรอบบิล" as YYYY-MM-DD (end of the billing cycle)
  channelHint: string | null;    // e.g. "Traditional Trade" from "(ฝ่ายขาย Traditional Trade)"; information only
}

export interface ParsedInvoice extends InvoiceHeader {
  declaredPhoneCount: number | null;
  subtotalCents: number | null;
  vatCents: number | null;
  totalCents: number | null;
  totalPages: number;
  rows: ParsedRow[];
  warnings: string[];
}

export interface ValidationCheck {
  code: string;
  ok: boolean;
  message: string;
}

const MONEY = String.raw`\d{1,3}(?:,\d{3})*\.\d{2}|\d+\.\d{2}`;
// "06 3818 1678   8   1,905.93": phone, page of details, amount (columns of the summary table).
const ROW_RE = new RegExp(
  String.raw`(?<![\d,.])(0\d)[ \t]+(\d{3,4})[ \t]+(\d{4})\s+(\d{1,4})\s+(${MONEY})(?![\d,.])`,
  "g",
);
const MONEY_RE = new RegExp(String.raw`^(?:${MONEY})$`);

const THAI_MONTHS: Record<string, number> = {
  "ม.ค.": 1, "ก.พ.": 2, "มี.ค.": 3, "เม.ย.": 4, "พ.ค.": 5, "มิ.ย.": 6, "ก.ค.": 7, "ส.ค.": 8, "ก.ย.": 9, "ต.ค.": 10, "พ.ย.": 11, "ธ.ค.": 12,
};

/** Reads the identifying fields from the first pages. Nothing is guessed: a field that cannot be read stays null. */
export function parseInvoiceHeader(text: string): InvoiceHeader & { warnings: string[] } {
  const warnings: string[] = [];
  const customerCode = text.match(/รหัสลูกค้า\s*:?\s*(\d{4,20})/)?.[1] ?? null;
  const invoiceNo = text.match(/เลขที่ใบแจ้งฯ?\s*:?\s*(\d[\d-]{6,40}\d)/)?.[1] ?? null;

  // Reference "<customer code><MM><YYYY>-1", e.g. 23889422122026-1 = customer 23889422, 12/2026.
  let billingMonth: number | null = null;
  let billingYear: number | null = null;
  const refRe = customerCode
    ? new RegExp(String.raw`(?<!\d)${customerCode}(0[1-9]|1[0-2])(\d{4})-\d(?!\d)`)
    : /(?<!\d)\d{8}(0[1-9]|1[0-2])(\d{4})-\d(?!\d)/;
  const ref = text.match(refRe);
  if (ref) {
    billingMonth = Number(ref[1]);
    billingYear = Number(ref[2]);
  }

  let cutoffDate: string | null = null;
  const cut = text.match(/วันตัดรอบบิล\s*:?\s*(\d{1,2})\s*(ม\.ค\.|ก\.พ\.|มี\.ค\.|เม\.ย\.|พ\.ค\.|มิ\.ย\.|ก\.ค\.|ส\.ค\.|ก\.ย\.|ต\.ค\.|พ\.ย\.|ธ\.ค\.)\s*(\d{4})/);
  if (cut) {
    const year = Number(cut[3]) > 2400 ? Number(cut[3]) - 543 : Number(cut[3]);
    cutoffDate = `${year}-${String(THAI_MONTHS[cut[2]]).padStart(2, "0")}-${cut[1].padStart(2, "0")}`;
  }

  const hint = text.match(/\(ฝ่ายขาย\s*([^)]{2,40})\)/)?.[1]?.replace(/\s+/g, " ").trim() ?? null;

  if (!customerCode) warnings.push("Customer code could not be read from the PDF.");
  if (!invoiceNo) warnings.push("Invoice number could not be read from the PDF.");
  if (billingMonth === null) warnings.push("Billing month/year could not be read from the PDF.");
  return { customerCode, invoiceNo, billingMonth, billingYear, cutoffDate, channelHint: hint, warnings };
}

/**
 * Reads the text of a True invoice (text-based PDF, one string per page).
 * Thai text is often unreadable in these files, so only digits and structure are used. Anything that
 * cannot be read is left null and reported; nothing is guessed.
 */
export function parseTrueInvoice(pages: string[]): ParsedInvoice {
  const warnings: string[] = [];
  const rows: ParsedRow[] = [];
  const text = pages.join("\n");
  const totalPages = pages.length;

  pages.forEach((pageText) => {
    for (const m of pageText.matchAll(ROW_RE)) {
      const phoneRaw = `${m[1]} ${m[2]} ${m[3]}`;
      const phone = normalizePhone(phoneRaw);
      const page = Number(m[4]);
      if (!phone || page < 1 || page > totalPages) {
        warnings.push(`Skipped unreadable row: ${m[0].replace(/\s+/g, " ")}`);
        continue;
      }
      rows.push({ phoneRaw, phone, page, amountCents: toCents(m[5]), amount: centsToDecimal(toCents(m[5])) });
    }
  });

  const header = parseInvoiceHeader(text);
  warnings.push(...header.warnings);
  const { customerCode, invoiceNo, billingMonth, billingYear, cutoffDate, channelHint } = header;

  // Declared phone count: "จำนวนหมายเลขโทรศัพท์: 170 หมายเลข" when Thai text is readable, else ": 170" alone on a line.
  const counts = new Map<number, number>();
  for (const m of text.matchAll(/จำนวนหมายเลขโทรศัพท์\s*:?\s*(\d{1,5})/g)) {
    counts.set(Number(m[1]), (counts.get(Number(m[1])) ?? 0) + 1);
  }
  if (counts.size === 0) {
    for (const m of text.matchAll(/^[ \t]*:[ \t]*(\d{1,5})[ \t]*$/gm)) {
      counts.set(Number(m[1]), (counts.get(Number(m[1])) ?? 0) + 1);
    }
  }
  const declaredPhoneCount = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  if (declaredPhoneCount === null) warnings.push("Declared phone count could not be read.");

  // Totals: "<subtotal> / 7% <vat> / <total>" in the first pages.
  let subtotalCents: number | null = null;
  let vatCents: number | null = null;
  let totalCents: number | null = null;
  const head = pages.slice(0, 2).join("\n");
  const labelled = (re: RegExp) => head.match(re)?.[1] ?? null;
  const sub = labelled(new RegExp(String.raw`รวมค่าบริการก่อนภาษีมูลค่าเพิ่ม\s*(${MONEY})`));
  const vat = labelled(new RegExp(String.raw`ภาษีมูลค่าเพิ่ม\s*\d{1,2}%\s*(${MONEY})`));
  const tot = labelled(new RegExp(String.raw`รวมค่าบริการรอบบิลปัจจุบัน\s*(${MONEY})`));
  if (sub && vat && tot) {
    subtotalCents = toCents(sub);
    vatCents = toCents(vat);
    totalCents = toCents(tot);
  } else {
    // Thai text unreadable: fall back to the layout "<subtotal> / 7% <vat> / <total>".
    const lines = head.split(/\r?\n/).map((l) => l.trim());
    const vatIdx = lines.findIndex((l) => /^\d{1,2}%\s+\S+$/.test(l) && MONEY_RE.test(l.split(/\s+/)[1]));
    if (vatIdx > 0 && vatIdx + 1 < lines.length) {
      const before = lines[vatIdx - 1];
      const after = lines[vatIdx + 1];
      if (MONEY_RE.test(before) && MONEY_RE.test(after)) {
        subtotalCents = toCents(before);
        vatCents = toCents(lines[vatIdx].split(/\s+/)[1]);
        totalCents = toCents(after);
      }
    }
  }
  if (subtotalCents === null) warnings.push("Invoice subtotal / VAT / total could not be read.");

  return { customerCode, invoiceNo, billingMonth, billingYear, cutoffDate, channelHint, declaredPhoneCount, subtotalCents, vatCents, totalCents, totalPages, rows, warnings };
}

export function validateParsedInvoice(p: ParsedInvoice): ValidationCheck[] {
  const checks: ValidationCheck[] = [];
  const rowSum = p.rows.reduce((s, r) => s + r.amountCents, 0);
  const phones = p.rows.map((r) => r.phone);
  const dupes = [...new Set(phones.filter((v, i) => phones.indexOf(v) !== i))];

  checks.push({
    code: "has_rows",
    ok: p.rows.length > 0,
    message: p.rows.length > 0 ? `อ่านได้ ${p.rows.length} เบอร์` : "ไม่พบรายการเบอร์โทรในไฟล์ (อาจเป็นไฟล์สแกนที่ต้องใช้ OCR)",
  });
  checks.push({
    code: "invoice_no",
    ok: p.invoiceNo !== null && p.customerCode !== null && p.billingMonth !== null && p.billingYear !== null,
    message: p.invoiceNo && p.customerCode
      ? `เลขที่ใบแจ้งหนี้ ${p.invoiceNo} · รหัสลูกค้า ${p.customerCode} · งวด ${p.billingMonth}/${p.billingYear}`
      : "อ่านเลขที่ใบแจ้งหนี้หรือรหัสลูกค้าไม่ได้",
  });
  checks.push({
    code: "count_matches",
    ok: p.declaredPhoneCount !== null && p.declaredPhoneCount === p.rows.length,
    message: p.declaredPhoneCount === null
      ? "อ่านจำนวนหมายเลขที่ระบุในใบแจ้งหนี้ไม่ได้"
      : `จำนวนเบอร์ที่อ่านได้ ${p.rows.length} / ในใบแจ้งหนี้ ${p.declaredPhoneCount}`,
  });
  checks.push({
    code: "sum_matches",
    ok: p.subtotalCents !== null && p.subtotalCents === rowSum,
    message: p.subtotalCents === null
      ? "อ่านยอดรวมก่อน VAT ไม่ได้"
      : `ผลรวมรายเบอร์ ${centsToDecimal(rowSum)} / ยอดก่อน VAT ในใบแจ้งหนี้ ${centsToDecimal(p.subtotalCents)}`,
  });
  checks.push({
    code: "vat_consistent",
    ok: p.subtotalCents !== null && p.vatCents !== null && p.totalCents !== null && p.subtotalCents + p.vatCents === p.totalCents,
    message: p.totalCents === null ? "ตรวจ VAT ไม่ได้" : `ก่อน VAT + VAT = ยอดรวม ${centsToDecimal(p.totalCents)}`,
  });
  checks.push({
    code: "no_duplicates",
    ok: dupes.length === 0,
    message: dupes.length === 0 ? "ไม่มีเบอร์ซ้ำในไฟล์" : `พบเบอร์ซ้ำในไฟล์: ${dupes.join(", ")}`,
  });
  checks.push({
    code: "no_unreadable_rows",
    ok: !p.warnings.some((w) => w.startsWith("Skipped")),
    message: p.warnings.some((w) => w.startsWith("Skipped")) ? "มีแถวที่อ่านไม่ได้ ระบบไม่เดาข้อมูล" : "ไม่มีแถวที่อ่านไม่ได้",
  });
  return checks;
}
