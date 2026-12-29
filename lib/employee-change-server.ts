import type postgres from "postgres";
import sql from "@/lib/db";
import { createClient } from "@/lib/supabase/server";
import { CHANGE_TYPES, type ChangeTypeDef } from "@/lib/employee-change-types";

type Queryable = postgres.ISql;

export async function currentUserEmail(): Promise<string | null> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  return data.user?.email ?? null;
}

export async function lookupName(q: Queryable, type: ChangeTypeDef, id: unknown): Promise<string | null> {
  if (typeof id !== "number") return null;
  const [row] = await q`SELECT ${q(type.nameColumn)} AS name FROM ${q(type.table)} WHERE id = ${id}`;
  return (row?.name as string | undefined) ?? null;
}

/**
 * One sales area = one active salesperson. Returns an error message when another active
 * employee already holds the area, otherwise null.
 */
export async function salesAreaConflict(
  q: Queryable,
  areaId: number | null | undefined,
  excludeEmployeeId?: number
): Promise<string | null> {
  if (typeof areaId !== "number") return null;
  const [row] = await q`
    SELECT e.first_name, e.last_name, e.employee_id, a.area_name
    FROM employees e
    JOIN sales_areas a ON a.id = e.sales_area_id
    WHERE e.sales_area_id = ${areaId} AND e.is_active
      AND (${excludeEmployeeId ?? null}::int IS NULL OR e.id <> ${excludeEmployeeId ?? null}::int)
    LIMIT 1`;
  if (!row) return null;
  return `เขตการขาย "${row.area_name}" มีพนักงานขายอยู่แล้ว (${row.first_name} ${row.last_name} รหัส ${row.employee_id}) 1 เขตมีพนักงานขายได้ 1 คนเท่านั้น`;
}

/** Writes a phone-number change to the history timeline. Never throws: a missing history table must not block the save. */
export async function recordPhoneChange(
  tx: postgres.TransactionSql,
  employeeId: number,
  oldPhone: string | null,
  newPhone: string | null,
  actor: string | null,
  reason: string | null = null,
  effectiveDate: string | null = null
): Promise<void> {
  const from = oldPhone?.trim() || null;
  const to = newPhone?.trim() || null;
  if (from === to) return;
  try {
    await tx.savepoint(async (sp) => {
      await sp`
        INSERT INTO employee_change_history
          (employee_id, change_type, old_value, new_value, effective_date, reason, status, applied_at, recorded_by)
        VALUES (${employeeId}, 'phone_change', ${sp.json({ id: null, name: from })}, ${sp.json({ id: null, name: to })},
                COALESCE(${effectiveDate}::date, CURRENT_DATE), ${reason}, 'applied', NOW(), ${actor})`;
    });
  } catch (error) {
    console.error("Failed to write phone change history:", error);
  }
}

/**
 * Future-dated changes stay "pending" until their effective date. There is no scheduler,
 * so due rows are applied the next time the employee page is opened.
 */
export async function applyDueChanges(employeeId: number): Promise<void> {
  try {
    await sql.begin(async (tx) => {
      const due = await tx`
        SELECT id, change_type, new_value
        FROM employee_change_history
        WHERE employee_id = ${employeeId} AND status = 'pending' AND effective_date <= (NOW() AT TIME ZONE 'Asia/Bangkok')::date
        ORDER BY effective_date, id
        FOR UPDATE
      `;
      for (const row of due) {
        const type = CHANGE_TYPES.find((t) => t.key === row.change_type);
        if (!type) continue;
        const newId = (row.new_value as { id: number | null }).id;
        if (type.key === "sales_area_transfer") {
          // Still occupied on the effective date: leave it pending until the area is free
          const conflict = await salesAreaConflict(tx, newId, employeeId);
          if (conflict) {
            console.warn(`Pending area change ${row.id} not applied: ${conflict}`);
            continue;
          }
        }
        await tx`UPDATE employees SET ${tx(type.column)} = ${newId}, updated_at = NOW() WHERE id = ${employeeId}`;
        await tx`UPDATE employee_change_history SET status = 'applied', applied_at = NOW() WHERE id = ${row.id}`;
      }
    });
  } catch (error) {
    // table not migrated yet (42P01) is expected until migration 017 is run; the page must still render
    if ((error as { code?: string }).code !== "42P01") {
      console.error("Failed to apply pending employee changes:", error);
    }
  }
}
