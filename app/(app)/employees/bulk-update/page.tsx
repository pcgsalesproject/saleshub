import { redirect } from "next/navigation";
import sql from "@/lib/db";
import { getCurrentRole } from "@/lib/roles";
import BulkEmployeeUpdate, { type AreaOption, type BulkEmployee, type Option } from "./BulkEmployeeUpdate";

export default async function BulkEmployeeUpdatePage() {
  if (await getCurrentRole() !== "admin") redirect("/employees");

  const [employees, areas, positions, departments] = await Promise.all([
    sql<BulkEmployee[]>`
      SELECT id, employee_id, prefix_th, first_name, last_name, phone, is_active,
             sales_area_id, position_id, department_id
      FROM employees ORDER BY employee_id`,
    sql<AreaOption[]>`SELECT id, area_name AS name, department AS department_id FROM sales_areas ORDER BY area_name`,
    sql<Option[]>`SELECT id, position AS name FROM positions ORDER BY position`,
    sql<Option[]>`SELECT id, name FROM departments ORDER BY name`,
  ]);

  return <BulkEmployeeUpdate employees={employees} areas={areas} positions={positions} departments={departments} />;
}
