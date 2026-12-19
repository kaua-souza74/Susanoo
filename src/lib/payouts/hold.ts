const DAY = 86_400_000;

/**
 * Dias que uma venda fica retida antes de entrar no saldo.
 * Pix passa do prazo de 7 dias de arrependimento; cartão espera mais por causa de contestações.
 */
export const PAYOUT_HOLD_DAYS = { pix: 8, card: 30 } as const;

export type Sale = { cents: number; createdAt: string; paymentMethod: string | null; name: string | null };
export type Release = { cents: number; releaseAt: string; name: string | null };

export type DeveloperBalance = {
  totalSalesCents: number;
  onHoldCents: number;
  availableCents: number;
  paidOutCents: number;
  salesCount: number;
  releases: Release[];
};

/** Forma de pagamento desconhecida usa o prazo maior. */
export function releaseTime(sale: Pick<Sale, "createdAt" | "paymentMethod">) {
  const days = sale.paymentMethod === "pix" ? PAYOUT_HOLD_DAYS.pix : PAYOUT_HOLD_DAYS.card;
  return new Date(sale.createdAt).getTime() + days * DAY;
}

export function computeBalance(sales: Sale[], paidOutCents: number, now = Date.now()): DeveloperBalance {
  let totalSalesCents = 0;
  let onHoldCents = 0;
  const releases: Release[] = [];
  for (const sale of sales) {
    totalSalesCents += sale.cents;
    const at = releaseTime(sale);
    if (at > now) {
      onHoldCents += sale.cents;
      releases.push({ cents: sale.cents, releaseAt: new Date(at).toISOString(), name: sale.name });
    }
  }
  releases.sort((a, b) => a.releaseAt.localeCompare(b.releaseAt));
  return {
    totalSalesCents,
    onHoldCents,
    availableCents: Math.max(0, totalSalesCents - onHoldCents - paidOutCents),
    paidOutCents,
    salesCount: sales.length,
    releases,
  };
}
