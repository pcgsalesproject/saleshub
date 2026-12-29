"use server";

import { createHash, randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import type postgres from "postgres";
import sql from "@/lib/db";
import { getPayments } from "@/lib/mobile-expense/queries";
import { createClient } from "@/lib/supabase/server";
import { centsToDecimal, toCents } from "@/lib/mobile-expense/money";
import {
  parseInvoiceHeader, parseTrueInvoice, validateParsedInvoice, type ParsedRow, type ValidationCheck,
} from "@/lib/mobile-expense/parser";
import { extractPdfHeaderText, extractPdfPages } from "@/lib/mobile-expense/pdf-text";
import {
  BUCKET, MAX_PDF_BYTES, audit, cycleFromCutoff, defaultCycle, departmentsAt, getAllowanceCents, requireExpenseAdmin,
  requireExpenseViewer, resolveOwners, type OwnerMatch,
} from "@/lib/mobile-expense/server";

type Fail = { ok: false; error: string };
type Q = postgres.ISql;

const PATH_RE = /^\d{4}\/[0-9a-f-]{36}\.pdf$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function fail(error: unknown, fallback = "เกิดข้อผิดพลาด กรุณาลองใหม่"): Fail {
  if ((error as { code?: string } | null)?.code === "23505") {
    return { ok: false, error: "ข้อมูลซ้ำกับรายการที่มีอยู่แล้ว (เลขที่ใบแจ้งหนี้หรือไฟล์เดียวกัน)" };
  }
  const message = error instanceof Error ? error.message : fallback;
  // Only our own Thai messages are shown; database / library errors are logged, not leaked.
  if (/[฀-๿]/.test(message)) return { ok: false, error: message };
  console.error("mobile-expense:", error);
  return { ok: false, error: fallback };
}

function refresh() {
  for (const p of ["dashboard", "invoices", "records", "collections", "reports", "settings"]) {
    revalidatePath(`/expense-monitor/${p}`);
  }
}

async function assertNotDuplicateInvoice(q: Q, provider: string, invoiceNo: string) {
  const [dup] = await q<{ id: number }[]>`
    SELECT id FROM mobile_invoices WHERE provider = ${provider} AND invoice_no = ${invoiceNo} AND status <> 'voided'`;
  if (dup) throw new Error(`ใบแจ้งหนี้เลขที่ ${invoiceNo} ถูกอัปโหลดไว้แล้ว (รายการ #${dup.id}) ไม่สามารถนำเข้าซ้ำได้`);
}

/** Step 1a: Admin asks for a one-time URL to upload the PDF straight to private Storage (keeps big files off the server). */
export async function createInvoiceUpload(raw: { size?: number }): Promise<{ ok: true; path: string; token: string } | Fail> {
  try {
    await requireExpenseAdmin();
    if (!Number.isFinite(raw.size) || (raw.size ?? 0) <= 0 || (raw.size ?? 0) > MAX_PDF_BYTES) {
      throw new Error("ไฟล์ต้องเป็น PDF ขนาดไม่เกิน 25 MB");
    }
    const path = `${new Date().getUTCFullYear()}/${randomUUID()}.pdf`;
    const supabase = await createClient();
    const { data, error } = await supabase.storage.from(BUCKET).createSignedUploadUrl(path);
    if (error || !data) {
      console.error("createSignedUploadUrl:", error);
      throw new Error("เตรียมการอัปโหลดไม่สำเร็จ ตรวจสอบว่าสร้าง bucket mobile-invoices แล้ว");
    }
    return { ok: true, path, token: data.token };
  } catch (e) {
    return fail(e);
  }
}

/**
 * Step 1b: after the browser uploaded the file, verify it server-side, read the invoice header (customer code, invoice
 * number, billing month) and register the invoice. No expense data is written yet.
 */
export async function registerInvoiceUpload(raw: { path?: string; originalFilename?: string }): Promise<{ ok: true; id: number } | Fail> {
  try {
    const actor = await requireExpenseAdmin();
    const path = String(raw.path ?? "");
    if (!PATH_RE.test(path)) throw new Error("ตำแหน่งไฟล์ไม่ถูกต้อง");
    const filename = String(raw.originalFilename ?? "invoice.pdf").replace(/[\r\n]/g, " ").slice(0, 200);

    const supabase = await createClient();
    const { data: blob, error } = await supabase.storage.from(BUCKET).download(path);
    if (error || !blob) throw new Error("ไม่พบไฟล์ที่อัปโหลด กรุณาลองใหม่");
    const bytes = new Uint8Array(await blob.arrayBuffer());
    if (bytes.length === 0 || bytes.length > MAX_PDF_BYTES) throw new Error("ไฟล์ต้องเป็น PDF ขนาดไม่เกิน 25 MB");
    const head = new TextDecoder("latin1").decode(bytes.subarray(0, 8));
    const tail = new TextDecoder("latin1").decode(bytes.subarray(Math.max(bytes.length - 2048, 0)));
    if (!head.startsWith("%PDF-")) throw new Error("ไฟล์นี้ไม่ใช่ PDF");
    if (!tail.includes("%%EOF")) throw new Error("ไฟล์ PDF ไม่สมบูรณ์หรือถูกตัดทอน");
    const sha = createHash("sha256").update(bytes).digest("hex");

    let header;
    try {
      header = parseInvoiceHeader((await extractPdfHeaderText(bytes)));
    } catch (e) {
      console.error("pdf header:", e);
      throw new Error("อ่านไฟล์ PDF ไม่สำเร็จ ไฟล์อาจเสียหายหรือเป็นไฟล์สแกนที่ต้องใช้ OCR");
    }
    if (!header.invoiceNo || !header.customerCode || !header.billingMonth || !header.billingYear) {
      throw new Error("อ่านเลขที่ใบแจ้งหนี้ รหัสลูกค้า หรือเดือนที่เรียกเก็บจากไฟล์ไม่ได้ ไฟล์อาจเป็นไฟล์สแกนหรือไม่ใช่ใบแจ้งหนี้ True ระบบไม่เดาข้อมูล");
    }
    const provider = "TRUE";

    const id = await sql.begin(async (tx) => {
      await assertNotDuplicateInvoice(tx, provider, header.invoiceNo!);
      const [sameFile] = await tx<{ id: number; invoice_no: string }[]>`
        SELECT id, invoice_no FROM mobile_invoices WHERE file_sha256 = ${sha} AND status <> 'voided'`;
      if (sameFile) throw new Error(`ไฟล์นี้เคยถูกอัปโหลดแล้ว (ใบแจ้งหนี้ ${sameFile.invoice_no})`);
      const [row] = await tx<{ id: number }[]>`
        INSERT INTO mobile_invoices (provider, invoice_no, customer_code, billing_year, billing_month, original_filename, file_path,
                                     file_sha256, file_size, status, created_by, updated_by)
        VALUES (${provider}, ${header.invoiceNo!}, ${header.customerCode!}, ${header.billingYear!}, ${header.billingMonth!}, ${filename}, ${path},
                ${sha}, ${bytes.length}, 'uploaded', ${actor}, ${actor})
        RETURNING id`;
      await audit(tx, "invoice", row.id, "upload", actor, {
        invoiceNo: header.invoiceNo, customerCode: header.customerCode, year: header.billingYear, month: header.billingMonth, sha256: sha, size: bytes.length,
      });
      return row.id;
    });
    refresh();
    return { ok: true, id };
  } catch (e) {
    return fail(e);
  }
}

/** Step 2: read the PDF text and store the parsed rows as a draft. Nothing is written to mobile_expenses. */
export async function parseInvoice(id: number): Promise<{ ok: true } | Fail> {
  try {
    const actor = await requireExpenseAdmin();
    const [inv] = await sql<{ file_path: string; status: string; billing_year: number; billing_month: number }[]>`
      SELECT file_path, status, billing_year, billing_month FROM mobile_invoices WHERE id = ${id}`;
    if (!inv) throw new Error("ไม่พบใบแจ้งหนี้");
    if (inv.status === "imported" || inv.status === "voided") throw new Error("ใบแจ้งหนี้นี้นำเข้าหรือยกเลิกแล้ว ไม่สามารถอ่านใหม่ได้");

    const supabase = await createClient();
    const { data: blob, error } = await supabase.storage.from(BUCKET).download(inv.file_path);
    if (error || !blob) throw new Error("ไม่พบไฟล์ต้นฉบับใน Storage");
    let pages: string[];
    try {
      pages = await extractPdfPages(new Uint8Array(await blob.arrayBuffer()));
    } catch (e) {
      console.error("pdf extract:", e);
      await sql`UPDATE mobile_invoices SET status = 'failed', parse_warnings = ${sql.json(["อ่านไฟล์ PDF ไม่สำเร็จ"])}, updated_by = ${actor}, updated_at = NOW() WHERE id = ${id}`;
      throw new Error("อ่านไฟล์ PDF ไม่สำเร็จ ไฟล์อาจเสียหายหรือเป็นไฟล์สแกนที่ต้องใช้ OCR");
    }
    const parsed = parseTrueInvoice(pages);
    const warnings = [...parsed.warnings];
    if (parsed.rows.length === 0) warnings.push("ไม่พบข้อความรายการเบอร์ในไฟล์ หากเป็นไฟล์สแกนต้องใช้ OCR (ระบบยังไม่รองรับและจะไม่เดาข้อมูล)");
    if (!parsed.invoiceNo || !parsed.customerCode) warnings.push("อ่านเลขที่ใบแจ้งหนี้หรือรหัสลูกค้าจากไฟล์ไม่ได้");
    // The cycle ends on the cut-off date printed on the invoice; it starts the day after the previous month's cut-off.
    const cycle = parsed.cutoffDate ? cycleFromCutoff(parsed.cutoffDate) : defaultCycle(inv.billing_year, inv.billing_month);
    const customerCode = parsed.customerCode;

    await sql.begin(async (tx) => {
      await tx`
        UPDATE mobile_invoices SET
          invoice_no = COALESCE(${parsed.invoiceNo}, invoice_no), customer_code = COALESCE(${customerCode}, customer_code),
          billing_year = COALESCE(${parsed.billingYear}, billing_year), billing_month = COALESCE(${parsed.billingMonth}, billing_month),
          channel = (SELECT a.channel FROM mobile_customer_accounts a WHERE a.is_active AND a.customer_code = COALESCE(${customerCode}, customer_code)),
          parsed_rows = ${tx.json(parsed.rows as never)}, parse_warnings = ${tx.json(warnings as never)},
          declared_phone_count = ${parsed.declaredPhoneCount},
          subtotal = ${parsed.subtotalCents === null ? null : centsToDecimal(parsed.subtotalCents)},
          vat = ${parsed.vatCents === null ? null : centsToDecimal(parsed.vatCents)},
          total = ${parsed.totalCents === null ? null : centsToDecimal(parsed.totalCents)},
          cycle_start = CASE WHEN ${Boolean(parsed.cutoffDate)} THEN ${cycle.start}::date ELSE COALESCE(cycle_start, ${cycle.start}::date) END,
          cycle_end = CASE WHEN ${Boolean(parsed.cutoffDate)} THEN ${cycle.end}::date ELSE COALESCE(cycle_end, ${cycle.end}::date) END,
          validation = ${tx.json({
            readInvoiceNo: parsed.invoiceNo, readCustomerCode: parsed.customerCode, readMonth: parsed.billingMonth,
            readYear: parsed.billingYear, channelHint: parsed.channelHint,
          } as never)},
          status = ${parsed.rows.length > 0 ? "parsed" : "failed"}, updated_by = ${actor}, updated_at = NOW()
        WHERE id = ${id}`;
      await audit(tx, "invoice", id, "parse", actor, { rows: parsed.rows.length, warnings });
    });
    refresh();
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function setInvoiceCycle(id: number, start: string, end: string): Promise<{ ok: true } | Fail> {
  try {
    const actor = await requireExpenseAdmin();
    if (!DATE_RE.test(start) || !DATE_RE.test(end) || start > end) throw new Error("ช่วงวันที่รอบบิลไม่ถูกต้อง");
    const res = await sql`
      UPDATE mobile_invoices SET cycle_start = ${start}::date, cycle_end = ${end}::date, status = CASE WHEN status = 'validated' THEN 'parsed' ELSE status END,
             updated_by = ${actor}, updated_at = NOW()
      WHERE id = ${id} AND status IN ('parsed', 'validated')`;
    if (res.count === 0) throw new Error("แก้ไขรอบบิลได้เฉพาะใบแจ้งหนี้ที่อ่านแล้วและยังไม่นำเข้า");
    await audit(sql, "invoice", id, "set_cycle", actor, { start, end });
    refresh();
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export interface PreviewRow extends ParsedRow {
  match: OwnerMatch;
  allowance: string;
  excess: string;
}

export interface InvoicePreview {
  invoice: {
    id: number; provider: string; invoiceNo: string; customerCode: string | null; channel: string | null; channelHint: string | null;
    year: number; month: number; status: string;
    cycleStart: string; cycleEnd: string; declaredPhoneCount: number | null;
    subtotal: string | null; vat: string | null; total: string | null; filename: string;
  };
  checks: ValidationCheck[];
  canConfirm: boolean;
  allowance: string | null;
  rows: PreviewRow[];
  warnings: string[];
  summary: { phones: number; matched: number; needsReview: number; unmatched: number; overBudget: number; totalExcess: string; totalAmount: string };
}

/** Builds the preview and the validation result from the stored draft. Read-only; used again inside the confirm transaction. */
async function buildPreview(q: Q, id: number): Promise<InvoicePreview> {
  const [inv] = await q<{
    id: number; provider: string; invoice_no: string; customer_code: string | null; billing_year: number; billing_month: number; status: string;
    cycle_start: string | null; cycle_end: string | null; declared_phone_count: number | null; subtotal: string | null;
    vat: string | null; total: string | null; original_filename: string; parsed_rows: ParsedRow[] | null;
    parse_warnings: string[] | null; validation: {
      readInvoiceNo: string | null; readCustomerCode: string | null; readMonth: number | null; readYear: number | null; channelHint: string | null;
    } | null;
  }[]>`
    SELECT id, provider, invoice_no, customer_code, billing_year, billing_month, status, cycle_start::text, cycle_end::text,
           declared_phone_count, subtotal::text, vat::text, total::text, original_filename, parsed_rows, parse_warnings, validation
    FROM mobile_invoices WHERE id = ${id}`;
  if (!inv) throw new Error("ไม่พบใบแจ้งหนี้");
  if (!inv.parsed_rows || !inv.cycle_start || !inv.cycle_end) throw new Error("ยังไม่ได้อ่านข้อมูลจากไฟล์ PDF");

  const rows = inv.parsed_rows;
  const read = inv.validation;
  const parsedLike = {
    customerCode: read?.readCustomerCode ?? null, invoiceNo: read?.readInvoiceNo ?? null, billingMonth: read?.readMonth ?? null,
    billingYear: read?.readYear ?? null, cutoffDate: null, channelHint: read?.channelHint ?? null,
    declaredPhoneCount: inv.declared_phone_count,
    subtotalCents: inv.subtotal === null ? null : toCents(inv.subtotal),
    vatCents: inv.vat === null ? null : toCents(inv.vat),
    totalCents: inv.total === null ? null : toCents(inv.total),
    totalPages: 0, rows, warnings: inv.parse_warnings ?? [],
  };
  const checks = validateParsedInvoice(parsedLike);
  checks.push({
    code: "matches_file",
    ok: parsedLike.invoiceNo === inv.invoice_no && parsedLike.customerCode === inv.customer_code
      && parsedLike.billingMonth === inv.billing_month && parsedLike.billingYear === inv.billing_year,
    message: parsedLike.invoiceNo === null
      ? "ไม่สามารถยืนยันข้อมูลหัวใบแจ้งหนี้จากไฟล์ได้ กรุณากด \"อ่านข้อมูลจาก PDF ใหม่\""
      : "ข้อมูลหัวใบแจ้งหนี้ที่บันทึกตรงกับที่อ่านจากไฟล์",
  });

  // Sales channel from the customer account table (Admin-managed); unmapped customers cannot be imported.
  const [account] = inv.customer_code
    ? await q<{ channel: string; account_name: string | null }[]>`
        SELECT channel, account_name FROM mobile_customer_accounts WHERE customer_code = ${inv.customer_code} AND is_active`
    : [];
  const channel = account?.channel ?? null;
  checks.push({
    code: "channel",
    ok: channel !== null,
    message: channel
      ? `ช่องทาง: ${channel} (รหัสลูกค้า ${inv.customer_code})${read?.channelHint && read.channelHint.toLowerCase() !== channel.toLowerCase() ? ` · หมายเหตุ: ในใบแจ้งหนี้ระบุ "${read.channelHint}"` : ""}`
      : `รหัสลูกค้า ${inv.customer_code ?? "-"} ยังไม่ได้กำหนดช่องทาง ไปที่ Customer Accounts เพื่อกำหนดก่อนนำเข้า${read?.channelHint ? ` (ในใบแจ้งหนี้ระบุ "${read.channelHint}")` : ""}`,
  });
  if (inv.customer_code) {
    const [sameMonth] = await q<{ id: number; invoice_no: string }[]>`
      SELECT id, invoice_no FROM mobile_invoices
      WHERE status = 'imported' AND id <> ${id} AND customer_code = ${inv.customer_code}
        AND billing_year = ${inv.billing_year} AND billing_month = ${inv.billing_month} LIMIT 1`;
    checks.push({
      code: "no_same_customer_period",
      ok: !sameMonth,
      message: sameMonth ? `รหัสลูกค้านี้นำเข้างวด ${inv.billing_month}/${inv.billing_year} ไปแล้ว (ใบแจ้งหนี้ ${sameMonth.invoice_no})` : "ยังไม่เคยนำเข้ารหัสลูกค้านี้ในงวดเดียวกัน",
    });
  }

  let allowanceCents: number | null = null;
  try {
    allowanceCents = await getAllowanceCents(q, inv.billing_year, inv.billing_month);
  } catch { /* reported as a failed check below */ }
  checks.push({
    code: "allowance",
    ok: allowanceCents !== null,
    message: allowanceCents === null ? "ยังไม่มีวงเงินสำหรับงวดนี้" : `วงเงินที่ใช้ในงวดนี้ ${centsToDecimal(allowanceCents)} บาท`,
  });

  const phones = rows.map((r) => r.phone);
  const [overlap] = await q<{ n: number }[]>`
    SELECT COUNT(*)::int AS n FROM mobile_expenses x JOIN mobile_invoices i ON i.id = x.invoice_id
    WHERE i.status = 'imported' AND i.id <> ${id} AND x.billing_year = ${inv.billing_year} AND x.billing_month = ${inv.billing_month}
      AND x.phone_normalized = ANY(${q.array(phones)})`;
  checks.push({
    code: "no_period_overlap",
    ok: overlap.n === 0,
    message: overlap.n === 0 ? "ไม่มีเบอร์ซ้ำกับใบแจ้งหนี้อื่นในงวดเดียวกัน" : `มี ${overlap.n} เบอร์ที่ถูกนำเข้าแล้วในงวดเดียวกันจากใบแจ้งหนี้อื่น`,
  });

  const owners = await resolveOwners(q, phones, inv.cycle_start, inv.cycle_end);
  const allowance = allowanceCents ?? 0;
  const previewRows: PreviewRow[] = rows.map((r) => ({
    ...r,
    match: owners.get(r.phone)!,
    allowance: centsToDecimal(allowance),
    excess: centsToDecimal(Math.max(r.amountCents - allowance, 0)),
  }));
  const totalExcess = previewRows.reduce((s, r) => s + toCents(r.excess), 0);
  const totalAmount = rows.reduce((s, r) => s + r.amountCents, 0);
  const count = (s: string) => previewRows.filter((r) => r.match.status === s).length;

  return {
    invoice: {
      id: inv.id, provider: inv.provider, invoiceNo: inv.invoice_no, customerCode: inv.customer_code, channel,
      channelHint: read?.channelHint ?? null, year: inv.billing_year, month: inv.billing_month,
      status: inv.status, cycleStart: inv.cycle_start, cycleEnd: inv.cycle_end, declaredPhoneCount: inv.declared_phone_count,
      subtotal: inv.subtotal, vat: inv.vat, total: inv.total, filename: inv.original_filename,
    },
    checks,
    canConfirm: checks.every((c) => c.ok) && (inv.status === "parsed" || inv.status === "validated"),
    allowance: allowanceCents === null ? null : centsToDecimal(allowanceCents),
    rows: previewRows,
    warnings: inv.parse_warnings ?? [],
    summary: {
      phones: previewRows.length, matched: count("matched"), needsReview: count("needs_review"), unmatched: count("unmatched"),
      overBudget: previewRows.filter((r) => toCents(r.excess) > 0).length,
      totalExcess: centsToDecimal(totalExcess), totalAmount: centsToDecimal(totalAmount),
    },
  };
}

/** Step 3 + 4: preview with validation. Marks the draft "validated" when every check passes. Read-only on real data. */
export async function previewInvoice(id: number): Promise<{ ok: true; preview: InvoicePreview } | Fail> {
  try {
    const actor = await requireExpenseAdmin();
    const preview = await buildPreview(sql, id);
    if (preview.invoice.status === "parsed" && preview.canConfirm) {
      await sql`UPDATE mobile_invoices SET status = 'validated', updated_by = ${actor}, updated_at = NOW() WHERE id = ${id} AND status = 'parsed'`;
      preview.invoice.status = "validated";
    }
    return { ok: true, preview };
  } catch (e) {
    return fail(e);
  }
}

/** Read-only preview for the invoice detail page (no status change). */
export async function getInvoicePreview(id: number): Promise<{ ok: true; preview: InvoicePreview } | Fail> {
  try {
    await requireExpenseAdmin();
    return { ok: true, preview: await buildPreview(sql, id) };
  } catch (e) {
    return fail(e);
  }
}

/** Step 5 + 6: the only place expense data is written. One transaction; re-validates everything first. */
export async function confirmInvoiceImport(id: number): Promise<{ ok: true; imported: number; collections: number } | Fail> {
  try {
    const actor = await requireExpenseAdmin();
    const result = await sql.begin(async (tx) => {
      const [locked] = await tx<{ status: string }[]>`SELECT status FROM mobile_invoices WHERE id = ${id} FOR UPDATE`;
      if (!locked) throw new Error("ไม่พบใบแจ้งหนี้");
      if (locked.status === "imported") throw new Error("ใบแจ้งหนี้นี้นำเข้าแล้ว");
      if (locked.status !== "parsed" && locked.status !== "validated") throw new Error("ใบแจ้งหนี้ยังไม่พร้อมนำเข้า");

      const preview = await buildPreview(tx, id);
      const failed = preview.checks.filter((c) => !c.ok);
      if (failed.length > 0) throw new Error(`ไม่ผ่านการตรวจสอบ: ${failed.map((c) => c.message).join(" | ")}`);
      const inv = preview.invoice;

      const records = preview.rows.map((r) => ({
        invoice_id: id, billing_year: inv.year, billing_month: inv.month,
        phone_raw: r.phoneRaw, phone_normalized: r.phone, source_page: r.page,
        amount: r.amount, allowance: r.allowance,
        employee_pk: r.match.status === "matched" ? r.match.employeePk : null,
        asset_id: r.match.assetId,
        employee_code_snapshot: r.match.status === "matched" ? r.match.employeeCode : null,
        employee_name_snapshot: r.match.status === "matched" ? r.match.employeeName : null,
        department_id_snapshot: r.match.status === "matched" ? r.match.departmentId : null,
        department_name_snapshot: r.match.status === "matched" ? r.match.departmentName : null,
        match_status: r.match.status, match_source: r.match.source, match_note: r.match.note,
        channel_snapshot: inv.channel,
        created_by: actor, updated_by: actor,
      }));
      const expenseCols = Object.keys(records[0]) as (keyof (typeof records)[number])[];
      const inserted = await tx<{ id: number; excess: string }[]>`
        INSERT INTO mobile_expenses ${tx(records, ...expenseCols)}
        RETURNING id, excess::text`;
      const due = inserted.filter((r) => toCents(r.excess) > 0).map((r) => ({ expense_id: r.id, amount_due: r.excess, status: "pending", updated_by: actor }));
      if (due.length > 0) {
        const dueCols = Object.keys(due[0]) as (keyof (typeof due)[number])[];
        await tx`INSERT INTO mobile_expense_collections ${tx(due, ...dueCols)}`;
      }
      await tx`UPDATE mobile_invoices SET channel = ${inv.channel}, status = 'imported', imported_at = NOW(), imported_by = ${actor}, updated_by = ${actor}, updated_at = NOW() WHERE id = ${id}`;
      await audit(tx, "invoice", id, "import", actor, {
        invoiceNo: inv.invoiceNo, customerCode: inv.customerCode, channel: inv.channel, phones: inserted.length, collections: due.length, allowance: preview.allowance,
        needsReview: preview.summary.needsReview, unmatched: preview.summary.unmatched, totalAmount: preview.summary.totalAmount,
      });
      return { imported: inserted.length, collections: due.length };
    });
    refresh();
    return { ok: true, ...result };
  } catch (e) {
    return fail(e);
  }
}

export async function voidInvoice(id: number, reason: string): Promise<{ ok: true } | Fail> {
  try {
    const actor = await requireExpenseAdmin();
    const why = String(reason ?? "").trim().slice(0, 500);
    if (!why) throw new Error("กรุณาระบุเหตุผลที่ยกเลิก");
    await sql.begin(async (tx) => {
      const [inv] = await tx<{ status: string }[]>`SELECT status FROM mobile_invoices WHERE id = ${id} FOR UPDATE`;
      if (!inv) throw new Error("ไม่พบใบแจ้งหนี้");
      if (inv.status === "voided") throw new Error("ยกเลิกไปแล้ว");
      if (inv.status === "imported") {
        throw new Error("ใบแจ้งหนี้ที่นำเข้าแล้วไม่สามารถยกเลิกได้ เพื่อรักษาความถูกต้องของข้อมูลย้อนหลัง หากข้อมูลผิดโปรดติดต่อผู้ดูแลระบบ");
      }
      await tx`UPDATE mobile_invoices SET status = 'voided', void_reason = ${why}, updated_by = ${actor}, updated_at = NOW() WHERE id = ${id}`;
      await audit(tx, "invoice", id, "void", actor, { reason: why });
    });
    refresh();
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

/** Assigns (or corrects) the responsible employee of an expense, using the department at billing time. Blocked once payments exist. */
export async function resolveMatch(expenseId: number, employeePk: number, note: string): Promise<{ ok: true } | Fail> {
  try {
    const actor = await requireExpenseAdmin();
    if (!Number.isInteger(employeePk)) throw new Error("กรุณาเลือกพนักงาน");
    await sql.begin(async (tx) => {
      const [x] = await tx<{ id: number; employee_pk: number | null; match_status: string; cycle_end: string }[]>`
        SELECT x.id, x.employee_pk, x.match_status, i.cycle_end::text AS cycle_end
        FROM mobile_expenses x JOIN mobile_invoices i ON i.id = x.invoice_id WHERE x.id = ${expenseId} FOR UPDATE OF x`;
      if (!x) throw new Error("ไม่พบรายการ");
      const [paid] = await tx<{ n: number }[]>`
        SELECT COUNT(*)::int AS n FROM mobile_expense_payments p JOIN mobile_expense_collections c ON c.id = p.collection_id
        WHERE c.expense_id = ${expenseId} AND p.voided_at IS NULL`;
      if (paid.n > 0) throw new Error("มีการชำระเงินแล้ว ไม่สามารถเปลี่ยนผู้รับผิดชอบได้");
      const [emp] = await tx<{ id: number; code: string; name: string }[]>`
        SELECT id, employee_id AS code, trim(concat_ws(' ', first_name, last_name)) AS name FROM employees WHERE id = ${employeePk}`;
      if (!emp) throw new Error("ไม่พบพนักงาน");
      const dept = (await departmentsAt(tx, [emp.id], x.cycle_end ?? new Date().toISOString().slice(0, 10))).get(emp.id);
      await tx`
        UPDATE mobile_expenses SET employee_pk = ${emp.id}, employee_code_snapshot = ${emp.code}, employee_name_snapshot = ${emp.name},
               department_id_snapshot = ${dept?.id ?? null}, department_name_snapshot = ${dept?.name ?? null},
               match_status = 'matched', match_source = 'manual_review', match_note = ${String(note ?? "").trim().slice(0, 500) || null},
               reviewed_by = ${actor}, reviewed_at = NOW(), updated_by = ${actor}, updated_at = NOW()
        WHERE id = ${expenseId}`;
      await audit(tx, "expense", expenseId, "resolve_match", actor, { from: x.employee_pk, to: emp.id, previousStatus: x.match_status, note });
    });
    refresh();
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

async function statusAfterPayments(q: Q, collectionId: number): Promise<string> {
  const [row] = await q<{ due: string; paid: string; status: string; notified_at: string | null }[]>`
    SELECT c.amount_due::text AS due, c.status, c.notified_at::text,
           COALESCE((SELECT SUM(p.amount) FROM mobile_expense_payments p WHERE p.collection_id = c.id AND p.voided_at IS NULL), 0)::text AS paid
    FROM mobile_expense_collections c WHERE c.id = ${collectionId}`;
  const due = toCents(row.due);
  const paid = toCents(row.paid);
  if (paid >= due) return "paid";
  if (paid > 0) return "partially_paid";
  return row.notified_at ? "notified" : "pending";
}

export async function recordPayment(input: {
  collectionId: number; amount: string; paidAt: string; paymentRef?: string; remark?: string;
}): Promise<{ ok: true } | Fail> {
  try {
    const actor = await requireExpenseAdmin();
    let cents: number;
    try { cents = toCents(String(input.amount)); } catch { throw new Error("จำนวนเงินไม่ถูกต้อง"); }
    if (cents <= 0) throw new Error("จำนวนเงินต้องมากกว่า 0");
    if (!DATE_RE.test(input.paidAt)) throw new Error("วันที่ชำระไม่ถูกต้อง");
    if (input.paidAt > new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10)) throw new Error("วันที่ชำระต้องไม่เกินวันนี้");
    await sql.begin(async (tx) => {
      const [c] = await tx<{ status: string; due: string; employee_pk: number | null }[]>`
        SELECT c.status, c.amount_due::text AS due, x.employee_pk
        FROM mobile_expense_collections c JOIN mobile_expenses x ON x.id = c.expense_id
        WHERE c.id = ${input.collectionId} FOR UPDATE OF c`;
      if (!c) throw new Error("ไม่พบรายการเรียกเก็บ");
      if (c.employee_pk === null) throw new Error("ยังไม่ได้ระบุผู้รับผิดชอบเบอร์นี้ กรุณาตรวจสอบการจับคู่ก่อนบันทึกการชำระ");
      if (c.status === "waived") throw new Error("รายการนี้ถูกยกเว้นแล้ว");
      const [sum] = await tx<{ paid: string }[]>`
        SELECT COALESCE(SUM(amount), 0)::text AS paid FROM mobile_expense_payments WHERE collection_id = ${input.collectionId} AND voided_at IS NULL`;
      const outstanding = toCents(c.due) - toCents(sum.paid);
      if (cents > outstanding) throw new Error(`จำนวนเงินเกินยอดค้างชำระ (${centsToDecimal(outstanding)} บาท)`);
      await tx`
        INSERT INTO mobile_expense_payments (collection_id, amount, paid_at, payment_ref, remark, created_by)
        VALUES (${input.collectionId}, ${centsToDecimal(cents)}, ${input.paidAt}::date,
                ${String(input.paymentRef ?? "").trim().slice(0, 100) || null}, ${String(input.remark ?? "").trim().slice(0, 500) || null}, ${actor})`;
      const status = await statusAfterPayments(tx, input.collectionId);
      await tx`UPDATE mobile_expense_collections SET status = ${status}, updated_by = ${actor}, updated_at = NOW() WHERE id = ${input.collectionId}`;
      await audit(tx, "collection", input.collectionId, "payment", actor, { amount: centsToDecimal(cents), paidAt: input.paidAt, ref: input.paymentRef ?? null, status });
    });
    refresh();
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function voidPayment(paymentId: number, reason: string): Promise<{ ok: true } | Fail> {
  try {
    const actor = await requireExpenseAdmin();
    const why = String(reason ?? "").trim().slice(0, 500);
    if (!why) throw new Error("กรุณาระบุเหตุผลที่ยกเลิกรายการชำระ");
    await sql.begin(async (tx) => {
      const [p] = await tx<{ collection_id: number; voided_at: string | null; amount: string }[]>`
        SELECT collection_id, voided_at::text, amount::text FROM mobile_expense_payments WHERE id = ${paymentId} FOR UPDATE`;
      if (!p) throw new Error("ไม่พบรายการชำระ");
      if (p.voided_at) throw new Error("รายการนี้ถูกยกเลิกแล้ว");
      await tx`UPDATE mobile_expense_payments SET voided_at = NOW(), voided_by = ${actor}, void_reason = ${why} WHERE id = ${paymentId}`;
      const status = await statusAfterPayments(tx, p.collection_id);
      await tx`UPDATE mobile_expense_collections SET status = ${status}, updated_by = ${actor}, updated_at = NOW() WHERE id = ${p.collection_id} AND status <> 'waived'`;
      await audit(tx, "collection", p.collection_id, "void_payment", actor, { paymentId, amount: p.amount, reason: why });
    });
    refresh();
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

/** Manual statuses only: Pending, Notified, Waived. Partially Paid / Paid always follow the recorded payments. */
export async function updateCollectionStatus(
  collectionId: number, target: "pending" | "notified" | "waived", remark?: string,
): Promise<{ ok: true } | Fail> {
  try {
    const actor = await requireExpenseAdmin();
    if (!["pending", "notified", "waived"].includes(target)) throw new Error("สถานะไม่ถูกต้อง");
    const note = String(remark ?? "").trim().slice(0, 500);
    if (target === "waived" && !note) throw new Error("การยกเว้นต้องระบุเหตุผลในหมายเหตุ");
    await sql.begin(async (tx) => {
      const [c] = await tx<{ status: string }[]>`SELECT status FROM mobile_expense_collections WHERE id = ${collectionId} FOR UPDATE`;
      if (!c) throw new Error("ไม่พบรายการเรียกเก็บ");
      await tx`
        UPDATE mobile_expense_collections SET
          notified_at = CASE WHEN ${target} = 'notified' THEN COALESCE(notified_at, CURRENT_DATE)
                             WHEN ${target} = 'pending' THEN NULL ELSE notified_at END,
          remark = ${note || null}, updated_by = ${actor}, updated_at = NOW()
        WHERE id = ${collectionId}`;
      const status = target === "waived" ? "waived" : await statusAfterPayments(tx, collectionId);
      await tx`UPDATE mobile_expense_collections SET status = ${status} WHERE id = ${collectionId}`;
      await audit(tx, "collection", collectionId, "status", actor, { from: c.status, to: status, remark: note || null });
    });
    refresh();
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

/** Adds a new allowance effective from the first of a month AFTER the latest imported billing period (never rewrites history). */
export async function updateAllowance(amount: string, effectiveFrom: string, note?: string): Promise<{ ok: true } | Fail> {
  try {
    const actor = await requireExpenseAdmin();
    let cents: number;
    try { cents = toCents(String(amount)); } catch { throw new Error("วงเงินไม่ถูกต้อง"); }
    if (cents < 0 || cents > 100_000_000) throw new Error("วงเงินต้องอยู่ระหว่าง 0 ถึง 1,000,000 บาท");
    if (!/^\d{4}-\d{2}-01$/.test(effectiveFrom)) throw new Error("วันที่เริ่มมีผลต้องเป็นวันที่ 1 ของเดือน");
    await sql.begin(async (tx) => {
      const [latest] = await tx<{ y: number | null; m: number | null }[]>`
        SELECT billing_year AS y, billing_month AS m FROM mobile_invoices WHERE status = 'imported'
        ORDER BY billing_year DESC, billing_month DESC LIMIT 1`;
      if (latest?.y) {
        const minimum = new Date(Date.UTC(latest.y, latest.m!, 1)).toISOString().slice(0, 10); // month after the latest imported period
        if (effectiveFrom < minimum) {
          throw new Error(`วงเงินใหม่มีผลได้ตั้งแต่รอบถัดไปหลังงวดที่นำเข้าล่าสุด คือตั้งแต่ ${minimum} เป็นต้นไป`);
        }
      }
      const [dup] = await tx<{ id: number }[]>`SELECT id FROM mobile_allowance_policy WHERE effective_from = ${effectiveFrom}::date`;
      if (dup) throw new Error("มีการกำหนดวงเงินที่เริ่มวันที่นี้แล้ว");
      await tx`INSERT INTO mobile_allowance_policy (allowance_amount, effective_from, note, created_by)
               VALUES (${centsToDecimal(cents)}, ${effectiveFrom}::date, ${String(note ?? "").trim().slice(0, 300) || null}, ${actor})`;
      await audit(tx, "allowance", null, "update", actor, { amount: centsToDecimal(cents), effectiveFrom, note: note ?? null });
    });
    refresh();
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

/** Employees for the "assign responsible person" picker. */
export async function searchEmployees(term: string) {
  await requireExpenseViewer();
  const like = `%${String(term ?? "").trim().replace(/[\\%_]/g, "\\$&")}%`;
  if (like === "%%") return [];
  return sql<{ id: number; code: string; name: string; department: string | null }[]>`
    SELECT e.id, e.employee_id AS code, trim(concat_ws(' ', e.first_name, e.last_name)) AS name, d.name AS department
    FROM employees e LEFT JOIN departments d ON d.id = e.department_id
    WHERE e.employee_id ILIKE ${like} OR e.first_name ILIKE ${like} OR e.last_name ILIKE ${like}
    ORDER BY e.employee_id LIMIT 15`;
}

/** Payment history of one collection (viewer level, read-only). */
export async function listPayments(collectionId: number) {
  return getPayments(Number(collectionId));
}

/** Adds or updates which sales channel a True customer code belongs to (applies to invoices imported afterwards). */
export async function saveCustomerAccount(input: { customerCode: string; channel: string; accountName?: string }): Promise<{ ok: true } | Fail> {
  try {
    const actor = await requireExpenseAdmin();
    const code = String(input.customerCode ?? "").trim();
    if (!/^\d{4,20}$/.test(code)) throw new Error("รหัสลูกค้าต้องเป็นตัวเลข 4-20 หลัก");
    const name = String(input.accountName ?? "").trim().slice(0, 200) || null;
    await sql.begin(async (tx) => {
      const [ch] = await tx<{ name: string }[]>`SELECT name FROM mobile_channels WHERE name = ${String(input.channel ?? "")}`;
      if (!ch) throw new Error("ไม่พบช่องทางที่เลือก");
      const [before] = await tx<{ channel: string; is_active: boolean }[]>`SELECT channel, is_active FROM mobile_customer_accounts WHERE customer_code = ${code}`;
      await tx`
        INSERT INTO mobile_customer_accounts (customer_code, channel, account_name, is_active, created_by, updated_by)
        VALUES (${code}, ${ch.name}, ${name}, TRUE, ${actor}, ${actor})
        ON CONFLICT (customer_code) DO UPDATE
          SET channel = EXCLUDED.channel, account_name = EXCLUDED.account_name, is_active = TRUE,
              updated_by = EXCLUDED.updated_by, updated_at = NOW()`;
      await audit(tx, "customer_account", null, before ? "update" : "create", actor, { customerCode: code, from: before?.channel ?? null, to: ch.name, name });
    });
    refresh();
    revalidatePath("/expense-monitor/accounts");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function setCustomerAccountActive(customerCode: string, active: boolean): Promise<{ ok: true } | Fail> {
  try {
    const actor = await requireExpenseAdmin();
    const code = String(customerCode ?? "").trim();
    const res = await sql`UPDATE mobile_customer_accounts SET is_active = ${Boolean(active)}, updated_by = ${actor}, updated_at = NOW() WHERE customer_code = ${code}`;
    if (res.count === 0) throw new Error("ไม่พบรหัสลูกค้า");
    await audit(sql, "customer_account", null, active ? "activate" : "deactivate", actor, { customerCode: code });
    refresh();
    revalidatePath("/expense-monitor/accounts");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}
