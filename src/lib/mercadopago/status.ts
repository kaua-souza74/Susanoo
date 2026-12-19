export const paymentStatuses = [
  "pending",
  "approved",
  "rejected",
  "cancelled",
  "refunded",
] as const;

export type PaymentStatus = (typeof paymentStatuses)[number];

export function normalizeMercadoPagoStatus(
  providerStatus: string | null | undefined,
  providerStatusDetail: string | null | undefined,
): PaymentStatus {
  const status = providerStatus?.trim().toLowerCase();
  const detail = providerStatusDetail?.trim().toLowerCase();

  // Chargeback é estorno forçado pelo banco do comprador: o acesso sai do mesmo jeito.
  if (status === "refunded" || detail === "refunded") return "refunded";
  if (status === "charged_back" || detail === "charged_back") return "refunded";
  if (status === "canceled" || status === "cancelled" || status === "expired") {
    return "cancelled";
  }
  if (status === "failed" || status === "rejected") return "rejected";
  if (status === "approved") return "approved";
  if (status === "processed" && detail === "accredited") return "approved";
  if (status === "processed" && detail === "partially_refunded") {
    return "approved";
  }

  return "pending";
}

export function canApplyPaymentStatus(
  currentStatus: PaymentStatus,
  nextStatus: PaymentStatus,
): boolean {
  if (currentStatus === nextStatus) return true;
  if (currentStatus === "pending") return true;
  if (currentStatus === "approved") return nextStatus === "refunded";

  return false;
}

/** Pedidos criados com credenciais de teste do Mercado Pago começam com ORDTST. */
export function isTestProviderOrder(providerOrderId: string | null | undefined): boolean {
  return Boolean(providerOrderId?.startsWith("ORDTST"));
}

export function isTerminalPaymentStatus(status: PaymentStatus): boolean {
  return status !== "pending";
}

/** Pagamento aprovado, mas em contestação no Mercado Pago: o acesso fica suspenso até a decisão. */
export function isPaymentInDispute(
  providerStatus: string | null | undefined,
  providerStatusDetail: string | null | undefined,
): boolean {
  const status = providerStatus?.trim().toLowerCase();
  const detail = providerStatusDetail?.trim().toLowerCase();
  return status === "in_mediation" || detail === "in_mediation" || detail === "in_process_chargeback" || detail === "disputed";
}
