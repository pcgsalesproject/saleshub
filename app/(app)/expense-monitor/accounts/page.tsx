import Header from "@/components/Header";
import { requireExpenseAdmin } from "@/lib/mobile-expense/server";
import { getCustomerAccounts } from "@/lib/mobile-expense/queries";
import AccountsManager from "./AccountsManager";

export const dynamic = "force-dynamic";

export default async function CustomerAccountsPage() {
  await requireExpenseAdmin();
  const { accounts, channels } = await getCustomerAccounts();
  return (
    <div>
      <Header title="Customer Accounts" subtitle="กำหนดว่ารหัสลูกค้า True แต่ละรหัสเป็นช่องทางใด (Traditional Trade / Modern Trade / Tablet)" />
      <AccountsManager accounts={accounts} channels={channels} />
    </div>
  );
}
