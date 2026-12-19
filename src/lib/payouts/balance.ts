import "server-only";

import { getAdminServiceClient } from "@/lib/admin/server";
import { computeBalance, type DeveloperBalance } from "@/lib/payouts/hold";

const one = <T,>(value: T | T[] | null | undefined) => (Array.isArray(value) ? value[0] : value) ?? null;

export async function getDeveloperBalance(devId: string): Promise<DeveloperBalance> {
  const db = getAdminServiceClient();
  const [sales, payouts] = await Promise.all([
    db.from("marketplace_purchases")
      .select("dev_revenue, created_at, payment_orders(payment_method), marketplace_templates(name)")
      .eq("dev_id", devId).eq("status", "completed"),
    db.from("developer_payouts").select("amount_cents").eq("dev_id", devId).eq("status", "paid"),
  ]);
  if (sales.error || payouts.error) throw new Error("balance_query_failed");

  return computeBalance(
    (sales.data ?? []).map((row) => ({
      cents: Math.round(Number(row.dev_revenue ?? 0) * 100),
      createdAt: row.created_at,
      paymentMethod: one(row.payment_orders)?.payment_method ?? null,
      name: one(row.marketplace_templates)?.name ?? null,
    })),
    (payouts.data ?? []).reduce((sum, row) => sum + Number(row.amount_cents ?? 0), 0),
  );
}
