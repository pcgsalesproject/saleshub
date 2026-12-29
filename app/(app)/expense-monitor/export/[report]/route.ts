import type { NextRequest } from "next/server";
import { buildWorkbook } from "@/lib/mobile-expense/excel";
import { getReport, isReportKey, REPORTS } from "@/lib/mobile-expense/reports";
import { readFilters } from "@/lib/mobile-expense/queries";
import { requireExpenseViewer } from "@/lib/mobile-expense/server";
import { MONTHS_TH } from "@/lib/mobile-expense/format";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest, { params }: { params: Promise<{ report: string }> }) {
  try {
    await requireExpenseViewer();
  } catch {
    return new Response("Forbidden", { status: 403 });
  }

  const { report } = await params;
  if (!isReportKey(report)) return new Response("Unknown report", { status: 404 });

  const sp = Object.fromEntries(request.nextUrl.searchParams.entries());
  const f = readFilters(sp);
  const table = await getReport(report, f);

  const notes = [
    `ช่วงข้อมูล: ปี ${f.year ?? "ทั้งหมด"} · เดือน ${f.month ? MONTHS_TH[f.month] : "ทั้งหมด"}`,
    "จำนวนเงินเป็นบาท ก่อน VAT · วงเงินในแต่ละแถวคือวงเงินที่ใช้ในรอบบิลนั้น",
  ];
  const buffer = await buildWorkbook(table, notes);
  const name = REPORTS.find((r) => r.key === report)?.title ?? "Expense Records";
  const stamp = new Date().toISOString().slice(0, 10);

  return new Response(new Uint8Array(buffer), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${name.replace(/\s+/g, "_")}_${stamp}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
