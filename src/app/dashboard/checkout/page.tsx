import { MarketplaceSimulationCheckout } from "@/components/marketplace/MarketplaceSimulationCheckout";
import { isMarketplaceSimulationEnabled } from "@/lib/commerce/marketplace-simulation.mjs";
import { isMercadoPagoSandboxEnabled } from "@/lib/mercadopago/checkout-mode";

export default function MarketplaceCheckoutPage() {
  if (isMarketplaceSimulationEnabled(process.env.NODE_ENV, process.env.NEXT_PUBLIC_SUSANOO_DEV_BUSINESS_WRITES)) {
    return <MarketplaceSimulationCheckout />;
  }
  return (
    <MarketplaceSimulationCheckout
      payment={{
        isSandbox: isMercadoPagoSandboxEnabled(),
        // Nome do titular da conta do Mercado Pago, que o banco mostra no Pix.
        pixReceiverName: process.env.PIX_RECEIVER_NAME?.replace(/[_\s]+/g, " ").trim() || null,
        brickDiagnosticsEnabled: process.env.VERCEL_ENV === "preview" || process.env.NODE_ENV === "development",
      }}
    />
  );
}
