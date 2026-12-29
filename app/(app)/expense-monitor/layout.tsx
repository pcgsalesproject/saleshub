import { requireMenuAccess } from "@/lib/menu-access";

export default async function ExpenseMonitorLayout({ children }: { children: React.ReactNode }) {
  await requireMenuAccess("expense_monitor");
  return children;
}
