import type { NextRequest } from "next/server";
import sql from "@/lib/db";
import { getCurrentRole } from "@/lib/roles";
import { EXPORT_COLUMNS } from "@/lib/employee-export";

// Neutralise spreadsheet formula injection, then quote for CSV.
function csvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  let text = value instanceof Date ? value.toISOString().slice(0, 10) : String(value);
  if (/^[=@\t\r]/.test(text) || /^[+-]\D/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export async function GET(request: NextRequest) {
  if (await getCurrentRole() !== "admin") {
    return new Response("Forbidden", { status: 403 });
  }

  const params = request.nextUrl.searchParams;
  const requested = (params.get("columns") ?? "").split(",");
  // Keep the canonical column order and drop unknown keys.
  const columns = EXPORT_COLUMNS.filter((c) => requested.includes(c.key));
  if (columns.length === 0) {
    return new Response("No columns selected", { status: 400 });
  }

  const department = params.get("department") ?? "";
  const status = params.get("status") ?? "active";
  const deptCond = department && Number.isInteger(Number(department))
    ? sql`AND e.department_id = ${Number(department)}`
    : sql``;
  const statusCond = status === "inactive" ? sql`AND e.is_active = false`
    : status === "all" ? sql``
    : sql`AND e.is_active = true`;

  const rows = await sql<Record<string, unknown>[]>`
    SELECT e.employee_id, e.prefix_th, e.first_name, e.last_name,
           e.prefix_en, e.first_name_en, e.last_name_en,
           e.phone, e.email, e.gender, e.date_of_birth, e.national_id,
           sa.area_name AS sales_area_name,
           d.name AS department_name,
           p.position AS position_name,
           NULLIF(concat_ws(' ', m.first_name, m.last_name), '') AS manager_name,
           e.start_date, e.resigned_at,
           CASE WHEN e.is_active THEN 'Active' ELSE 'Inactive' END AS status
    FROM employees e
    LEFT JOIN departments d  ON e.department_id = d.id
    LEFT JOIN positions   p  ON e.position_id   = p.id
    LEFT JOIN sales_areas sa ON e.sales_area_id = sa.id
    LEFT JOIN employees   m  ON e.manager_id    = m.id
    WHERE 1=1
    ${deptCond}
    ${statusCond}
    ORDER BY e.employee_id
  `;

  const lines = [
    columns.map((c) => csvCell(c.label)).join(","),
    ...rows.map((row) => columns.map((c) => csvCell(row[c.key])).join(",")),
  ];
  // BOM so Excel opens Thai text as UTF-8.
  const body = "﻿" + lines.join("\r\n") + "\r\n";
  const stamp = new Date().toISOString().slice(0, 10);

  return new Response(body, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="employees-${stamp}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
