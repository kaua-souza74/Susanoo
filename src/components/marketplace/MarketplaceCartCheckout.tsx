"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Loader2, ShoppingBag } from "lucide-react";

import { CheckoutExperience } from "@/app/checkout/checkout-experience";
import { useCart } from "@/components/CartContext";
import { supabase } from "@/lib/supabase";
import { loadMarketplaceSimulation, type SimulationItem } from "@/lib/commerce/marketplace-simulation.mjs";

const SANDBOX_AMOUNT_IN_CENTS = 5_000;

const money = (cents: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(cents / 100);

/** Checkout real do carrinho: o servidor recalcula o total e o Mercado Pago cobra. */
export function MarketplaceCartCheckout({
  isSandbox,
  brickDiagnosticsEnabled,
}: {
  isSandbox: boolean;
  brickDiagnosticsEnabled: boolean;
}) {
  const { items, cartError, removeFromCart } = useCart();
  const [lines, setLines] = useState<SimulationItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [frozen, setFrozen] = useState<SimulationItem[] | null>(null);

  const templateItems = useMemo(
    () => items.filter((item) => item.source === "marketplace_template"),
    [items],
  );
  const consultationItems = items.filter((item) => item.source !== "marketplace_template");
  const itemsKey = templateItems.map((item) => item.id).sort().join("|");

  // Confere preço e disponibilidade no catálogo sempre que o carrinho muda.
  useEffect(() => {
    if (frozen) return;
    let active = true;
    if (!templateItems.length) {
      queueMicrotask(() => { if (active) { setLines([]); setError(null); } });
      return () => { active = false; };
    }
    queueMicrotask(() => { if (active) { setLines(null); setError(null); } });
    loadMarketplaceSimulation(supabase, templateItems)
      .then((result) => { if (active) setLines(result); })
      .catch((failure) => {
        if (active) setError(failure instanceof Error ? failure.message : "Não foi possível conferir o carrinho.");
      });
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [itemsKey, frozen]);

  const shown = frozen ?? lines;
  const total = (shown ?? []).reduce((sum, line) => sum + (line.amountInCents ?? 0), 0);
  const amountInCents = isSandbox ? SANDBOX_AMOUNT_IN_CENTS : total;
  const cartIds = useMemo(() => (shown ?? []).map((line) => line.id.toLowerCase()).sort(), [shown]);

  const handleApproved = () => {
    if (frozen || !lines) return;
    setFrozen(lines);
    void (async () => {
      for (const line of lines) await removeFromCart(line);
    })();
  };

  if (error || cartError) {
    return <CartNotice title="Não foi possível abrir o pagamento" text={error || cartError || ""} />;
  }
  if (shown === null) {
    return (
      <main className="flex min-h-full items-center justify-center py-24 text-foreground/60">
        <Loader2 className="h-6 w-6 animate-spin" aria-label="Conferindo o carrinho" />
      </main>
    );
  }
  if (!shown.length) {
    return (
      <CartNotice
        title="Seu carrinho está vazio"
        text={consultationItems.length
          ? "Os projetos da vitrine são sob consulta: fale com a equipe pelo chat para combinar valor e prazo."
          : "Escolha um site no marketplace para continuar."}
      />
    );
  }
  if (!isSandbox && total <= 0) {
    return <CartNotice title="Carrinho sem valor" text="Os sites do carrinho estão sem preço válido. Fale com a equipe." />;
  }

  return (
    <>
      {consultationItems.length > 0 && !frozen ? (
        <p className="mx-auto mt-4 max-w-3xl rounded-lg border border-amber-400/20 bg-amber-400/[0.06] px-4 py-3 text-sm text-amber-200/90">
          {consultationItems.length === 1 ? "1 projeto da vitrine ficou" : `${consultationItems.length} projetos da vitrine ficaram`} fora do pagamento porque é sob consulta. Fale com a equipe pelo chat.
        </p>
      ) : null}
      <CheckoutExperience
        key={`${cartIds.join("|")}-${total}`}
        service={{
          id: "marketplace-cart",
          name: shown.length === 1 ? shown[0]!.name : `${shown.length} sites do marketplace`,
          description: "Sites do marketplace selecionados no seu carrinho.",
          deliveryLabel: "Site do marketplace",
          formattedPrice: money(amountInCents),
          amountInCents,
          isSandbox,
          sessionScope: `cart-${total}-${hashIds(cartIds)}`,
        }}
        cartItems={cartIds}
        summaryLines={shown.map((line) => ({ name: line.name, formattedPrice: money(line.amountInCents ?? 0) }))}
        brickDiagnosticsEnabled={brickDiagnosticsEnabled}
        onApproved={handleApproved}
        backHref="/marketplace"
        backLabel="Voltar ao marketplace"
        successHref="/projects"
        successLabel="Ver em Minhas compras"
      />
    </>
  );
}

function hashIds(ids: string[]): string {
  let hash = 0;
  for (const char of ids.join("|")) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return hash.toString(36);
}

function CartNotice({ title, text }: { title: string; text: string }) {
  return (
    <main className="flex min-h-full flex-col items-center justify-center px-6 py-16 text-center text-foreground">
      <div className="mb-6 flex h-16 w-16 items-center justify-center rounded-2xl border border-accent/20 bg-accent/10 text-accent">
        <ShoppingBag className="h-8 w-8" aria-hidden="true" />
      </div>
      <h1 className="max-w-xl text-2xl font-semibold">{title}</h1>
      <p className="mt-3 max-w-lg text-sm leading-6 text-foreground/60">{text}</p>
      <Link href="/marketplace" className="mt-8 inline-flex items-center gap-2 rounded-xl bg-accent px-5 py-3 text-sm font-semibold text-white transition hover:bg-accent/90">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Voltar ao marketplace
      </Link>
    </main>
  );
}
