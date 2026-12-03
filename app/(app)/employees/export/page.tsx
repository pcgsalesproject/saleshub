import { redirect } from "next/navigation";
import sql from "@/lib/db";
import { getCurrentRole } from "@/lib/roles";
import type { Department } from "@/lib/types";
import Header from "@/components/Header";
import ExportForm from "./ExportForm";

export default async function EmployeeExportPage() {
  if (await getCurrentRole() !== "admin") redirect("/employees");

  const departments = await sql<Department[]>`SELECT id, name FROM departments ORDER BY name`;

  return (
    <div>
      <Header title="Export Employee" subtitle="เลือกคอลัมน์ที่ต้องการแล้วดาวน์โหลดเป็นไฟล์ CSV" />
      <ExportForm departments={departments} />
    </div>
  );
}
