import Link from "next/link";
import { ArrowLeft, ShoppingBag } from "lucide-react";
import { MarketplaceSimulationCheckout } from "@/components/marketplace/MarketplaceSimulationCheckout";
import { isMarketplaceSimulationEnabled } from "@/lib/commerce/marketplace-simulation.mjs";

export default function LegacyCheckoutPage() {
  if (isMarketplaceSimulationEnabled(process.env.NODE_ENV, process.env.NEXT_PUBLIC_SUSANOO_DEV_BUSINESS_WRITES)) {
    return <MarketplaceSimulationCheckout />;
  }
  return (
    <main className="flex min-h-full flex-col items-center justify-center px-6 py-16 text-center text-foreground">
      <div className="mb-6 flex h-16 w-16 items-center justify-center rounded-2xl border border-accent/20 bg-accent/10 text-accent">
        <ShoppingBag className="h-8 w-8" aria-hidden="true" />
      </div>
      <p className="mb-3 text-xs font-black uppercase tracking-[0.2em] text-accent">Checkout temporariamente indisponível</p>
      <h1 className="max-w-xl text-3xl font-black">Estamos preparando uma forma segura de concluir compras do marketplace.</h1>
      <p className="mt-4 max-w-lg text-sm leading-6 text-foreground/60">
        Seus itens continuam no carrinho. Você poderá concluir o pedido assim que esta etapa estiver disponível.
      </p>
      <Link
        href="/marketplace"
        className="mt-8 inline-flex items-center gap-2 rounded-xl bg-accent px-5 py-3 text-sm font-bold text-white transition hover:bg-accent/90"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Voltar ao marketplace e carrinho
      </Link>
    </main>
  );
}
