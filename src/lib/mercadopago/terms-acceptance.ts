import "server-only";

import { LEGAL_VERSION } from "@/lib/legal-version";
import { MarketplaceCartError } from "./marketplace-cart";
import { getSupabaseAdminClient } from "./supabase-admin";

/** Sem aceite da versão atual dos termos não há cobrança. */
export function assertTermsAccepted(version: unknown): void {
  if (version === LEGAL_VERSION) return;
  throw new MarketplaceCartError(
    version
      ? "Os termos foram atualizados. Recarregue a página e aceite a nova versão."
      : "Aceite os Termos de Serviço e a Política de Privacidade para pagar.",
    400,
  );
}

/** Guarda no pedido a versão aceita e o horário. Repetir a chamada mantém o primeiro registro. */
export async function recordTermsAcceptance(orderId: string): Promise<void> {
  const { error } = await getSupabaseAdminClient()
    .from("payment_orders")
    .update({ terms_version: LEGAL_VERSION, terms_accepted_at: new Date().toISOString() })
    .eq("id", orderId)
    .is("terms_accepted_at", null);
  if (error) throw new MarketplaceCartError("Não foi possível registrar o aceite dos termos. Tente novamente.", 503);
}
