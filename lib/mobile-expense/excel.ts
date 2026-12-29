import ExcelJS from "exceljs";
import type { ReportTable } from "./reports";

// Text that a spreadsheet could execute as a formula is prefixed with an apostrophe (same rule as the CSV exports).
function safeText(value: string): string {
  return /^[=@\t\r]/.test(value) || /^[+-]\D/.test(value) ? `'${value}` : value;
}

export async function buildWorkbook(table: ReportTable, notes: string[]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "SalesHub";
  wb.created = new Date();
  const ws = wb.addWorksheet(table.title.slice(0, 31));

  ws.addRow([table.title]).font = { bold: true, size: 14, color: { argb: "FF102E5A" } };
  for (const n of notes) ws.addRow([safeText(n)]).font = { color: { argb: "FF6B7280" } };
  ws.addRow([]);

  const header = ws.addRow(table.columns.map((c) => c.label));
  header.font = { bold: true, color: { argb: "FFFFFFFF" } };
  header.eachCell((cell) => {
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF102E5A" } };
    cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
  });
  const headerRow = header.number;

  table.columns.forEach((c, idx) => {
    const col = ws.getColumn(idx + 1);
    col.width = Math.max(14, Math.min(34, c.label.length + 6));
    if (c.numeric) col.numFmt = "#,##0.00";
  });

  for (const row of table.rows) {
    const cells = table.columns.map((c) => {
      const v = row[c.key];
      if (v === null || v === undefined || v === "") return null;
      if (c.numeric && typeof v === "string" && /^-?\d+(\.\d+)?$/.test(v)) return Number(v);
      return typeof v === "string" ? safeText(v) : v;
    });
    const r = ws.addRow(cells);
    table.columns.forEach((c, idx) => {
      if (c.numeric) r.getCell(idx + 1).alignment = { horizontal: "right" };
    });
  }

  ws.views = [{ state: "frozen", ySplit: headerRow }];
  if (table.rows.length > 0) ws.autoFilter = { from: { row: headerRow, column: 1 }, to: { row: headerRow, column: table.columns.length } };
  return Buffer.from(await wb.xlsx.writeBuffer());
}
