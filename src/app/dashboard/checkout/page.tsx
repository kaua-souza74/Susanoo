import { MarketplaceSimulationCheckout } from "@/components/marketplace/MarketplaceSimulationCheckout";
import { MarketplaceCartCheckout } from "@/components/marketplace/MarketplaceCartCheckout";
import { isMarketplaceSimulationEnabled } from "@/lib/commerce/marketplace-simulation.mjs";
import { isMercadoPagoSandboxEnabled } from "@/lib/mercadopago/checkout-mode";

export default function MarketplaceCheckoutPage() {
  if (isMarketplaceSimulationEnabled(process.env.NODE_ENV, process.env.NEXT_PUBLIC_SUSANOO_DEV_BUSINESS_WRITES)) {
    return <MarketplaceSimulationCheckout />;
  }
  return (
    <MarketplaceCartCheckout
      isSandbox={isMercadoPagoSandboxEnabled()}
      brickDiagnosticsEnabled={process.env.VERCEL_ENV === "preview" || process.env.NODE_ENV === "development"}
    />
  );
}
