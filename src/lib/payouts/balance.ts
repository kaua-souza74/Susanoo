import "server-only";

import { getAdminServiceClient } from "@/lib/admin/server";

/** Dias que uma venda fica retida antes de entrar no saldo, por causa de estornos e contestações. */
export const PAYOUT_HOLD_DAYS = 30;

export type DeveloperBalance = {
  totalSalesCents: number;
  onHoldCents: number;
  availableCents: number;
  paidOutCents: number;
  salesCount: number;
  nextReleaseAt: string | null;
};

const toCents = (value: unknown) => Math.round(Number(value ?? 0) * 100);

export async function getDeveloperBalance(devId: string): Promise<DeveloperBalance> {
  const db = getAdminServiceClient();
  const [sales, payouts] = await Promise.all([
    db.from("marketplace_purchases").select("dev_revenue, created_at").eq("dev_id", devId).eq("status", "completed"),
    db.from("developer_payouts").select("amount_cents").eq("dev_id", devId).eq("status", "paid"),
  ]);
  if (sales.error || payouts.error) throw new Error("balance_query_failed");

  const releaseCutoff = Date.now() - PAYOUT_HOLD_DAYS * 86_400_000;
  let totalSalesCents = 0;
  let releasedCents = 0;
  let nextRelease: number | null = null;
  for (const row of sales.data ?? []) {
    const cents = toCents(row.dev_revenue);
    totalSalesCents += cents;
    const createdAt = new Date(row.created_at).getTime();
    if (createdAt <= releaseCutoff) releasedCents += cents;
    else {
      const releaseAt = createdAt + PAYOUT_HOLD_DAYS * 86_400_000;
      nextRelease = nextRelease === null ? releaseAt : Math.min(nextRelease, releaseAt);
    }
  }
  const paidOutCents = (payouts.data ?? []).reduce((sum, row) => sum + Number(row.amount_cents ?? 0), 0);

  return {
    totalSalesCents,
    onHoldCents: totalSalesCents - releasedCents,
    availableCents: Math.max(0, releasedCents - paidOutCents),
    paidOutCents,
    salesCount: sales.data?.length ?? 0,
    nextReleaseAt: nextRelease === null ? null : new Date(nextRelease).toISOString(),
  };
}
