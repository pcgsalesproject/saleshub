import { extractText, getDocumentProxy } from "unpdf";

// A row of the per-number summary table: "06 3818 1678   8   1,905.93".
const ROW_HINT = /(?<![\d,.])0\d[ \t]+\d{3,4}[ \t]+\d{4}\s+\d{1,4}\s+(?:\d{1,3}(?:,\d{3})*|\d+)\.\d{2}(?![\d,.])/;
const HEADER_PAGES = 2;       // invoice number, subtotal / VAT / total
const SCAN_LIMIT = 60;        // how far to look for the summary table before reading everything

/**
 * Text of a text-based PDF, one string per page (same length as the PDF). Real invoices run to hundreds of pages,
 * so only the header pages and the summary table are read; the other pages stay empty. If no summary rows are
 * found in the first pages, the whole file is read. Scanned (image-only) PDFs give empty text: OCR is not supported.
 */
export async function extractPdfPages(data: Uint8Array): Promise<string[]> {
  const pdf = await getDocumentProxy(data);
  const total = pdf.numPages;
  const pages: string[] = new Array(total).fill("");
  const read = async (n: number) => {
    const { text } = await extractText(pdf, { pages: [n] });
    pages[n - 1] = text[0] ?? "";
    return pages[n - 1];
  };

  for (let n = 1; n <= Math.min(HEADER_PAGES, total); n++) await read(n);
  let sawRows = false;
  for (let n = HEADER_PAGES + 1; n <= Math.min(SCAN_LIMIT, total); n++) {
    const hasRows = ROW_HINT.test(await read(n));
    if (hasRows) sawRows = true;
    else if (sawRows) break; // the summary table is contiguous: it ended
  }
  if (!sawRows) for (let n = 1; n <= total; n++) if (!pages[n - 1]) await read(n);
  return pages;
}

/** Text of the first pages only (invoice header): cheap enough to run at upload time. */
export async function extractPdfHeaderText(data: Uint8Array): Promise<string> {
  const pdf = await getDocumentProxy(data);
  const { text } = await extractText(pdf, { pages: [1, 2] });
  return text.join("\n");
}
