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
