"use client";

import { BuyerGuide } from "@/components/workspace/BuyerGuide";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import { ArrowLeft, ArrowRight, Barcode, Check, Copy, CreditCard, ExternalLink, Loader2, Lock, MessageSquareText, PenLine, QrCode, RotateCcw, ShieldCheck, ShoppingBag, Trash2 } from "lucide-react";
import { MercadoPagoCardBrick } from "@/components/checkout/MercadoPagoCardBrick";
import { LEGAL_VERSION } from "@/lib/legal-version";
import type { PixOrderResponse } from "@/lib/mercadopago/types";
import { useCart } from "@/components/CartContext";
import { supabase } from "@/lib/supabase";
import { loadMarketplaceSimulation, type SimulationItem } from "@/lib/commerce/marketplace-simulation.mjs";
import { ProgressiveImage } from "@/components/ui/progressive-image";
import { PROCESS_STAGES } from "@/components/workspace/ProjectAside";

const money = (cents: number) => (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const EASE = [0.22, 1, 0.36, 1] as const;

type Step = 0 | 1 | 2;
type Method = "pix" | "card" | "boleto";

const STEPS = ["Carrinho", "Pagamento", "Confirmação"] as const;

const METHODS: { key: Method; label: string; hint: string; icon: typeof QrCode }[] = [
  { key: "pix", label: "Pix", hint: "Aprovação na hora", icon: QrCode },
  { key: "card", label: "Cartão de crédito", hint: "Em até 12x", icon: CreditCard },
  { key: "boleto", label: "Boleto", hint: "Compensa em até 3 dias úteis", icon: Barcode },
];

export function MercadoPagoBadge({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs text-foreground/60 ${className}`}>
      <Lock className="h-3 w-3" aria-hidden="true" />
      Pagamento processado pelo <span className="font-semibold text-[#00b1ea]">Mercado Pago</span>
    </span>
  );
}

const SANDBOX_AMOUNT_IN_CENTS = 5_000;
// Abaixo disso a API do Mercado Pago não oferece nenhuma forma de pagamento com cartão.
const CARD_MIN_AMOUNT_IN_CENTS = 50;
const PIX_POLL_MS = 5_000;

type RealPayment = { isSandbox: boolean; brickDiagnosticsEnabled: boolean; pixReceiverName: string | null };

/**
 * Checkout do carrinho. Sem `payment` é a simulação local (sem cobrança);
 * com `payment` cobra de verdade pelo Mercado Pago (Pix e cartão).
 */
export function MarketplaceSimulationCheckout({ payment }: { payment?: RealPayment } = {}) {
  const real = Boolean(payment);
  const methods = real ? METHODS.filter(m => m.key !== "boleto") : METHODS;
  const { items, cartError, removeFromCart } = useCart();
  const [pixOrder, setPixOrder] = useState<PixOrderResponse | null>(null);
  const [pixDeadline, setPixDeadline] = useState<number | null>(null);
  const [pixExpired, setPixExpired] = useState(false);
  const [copied, setCopied] = useState(false);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [catalog, setCatalog] = useState<SimulationItem[] | null>(null);
  const [checking, setChecking] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [step, setStep] = useState<Step>(0);
  const [method, setMethod] = useState<Method>("pix");
  const [purchased, setPurchased] = useState<SimulationItem[]>([]);
  const [projectIds, setProjectIds] = useState<string[]>([]);

  const itemsKey = items.map(i => `${i.source}:${i.id}`).join("|");

  // Re-validate prices and availability against the catalog whenever the cart changes.
  useEffect(() => {
    if (step === 2) return;
    let active = true;
    if (!items.length) { queueMicrotask(() => { if (active) setCatalog([]); }); return () => { active = false; }; }
    queueMicrotask(() => { if (active) { setChecking(true); setError(null); } });
    loadMarketplaceSimulation(supabase, items)
      .then(result => { if (active) setCatalog(result); })
      .catch(failure => { if (active) { setCatalog(null); setError(failure instanceof Error ? failure.message : "Não foi possível conferir o carrinho."); } })
      .finally(() => { if (active) setChecking(false); });
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [itemsKey, step]);

  const lines = catalog ?? [];
  const hasConsultation = lines.some(line => line.amountInCents === null);
  const canContinue = !checking && !error && !cartError && lines.length > 0 && !(real && hasConsultation);
  const linesTotal = lines.reduce((sum, line) => sum + (line.amountInCents ?? 0), 0);
  const chargeCents = payment?.isSandbox ? SANDBOX_AMOUNT_IN_CENTS : linesTotal;
  const cartIds = lines.map(line => line.id.toLowerCase()).sort();
  const sessionScope = `cart-${linesTotal}-${hashIds(cartIds)}`;

  const finishReal = () => {
    if (step === 2) return;
    setPurchased(lines);
    setProjectIds([]);
    setStep(2);
    void (async () => { for (const item of lines) await removeFromCart(item); })();
  };

  const createPix = async () => {
    setSubmitting(true);
    setError(null);
    try {
      const { data } = await supabase.auth.getSession();
      if (!data.session?.access_token) throw new Error("Entre na sua conta para continuar.");
      const response = await fetch("/api/mercadopago/order", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session.access_token}` },
        body: JSON.stringify({
          serviceId: "marketplace-cart",
          paymentMethod: "pix",
          checkoutSessionId: checkoutSessionFor(sessionScope),
          cartItems: cartIds,
          termsVersion: LEGAL_VERSION,
        }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || !result?.orderId) throw new Error(result?.error || "Não foi possível gerar o Pix.");
      setPixOrder(result as PixOrderResponse);
      if (result.status === "pending") {
        const createdAt = rememberPendingPix(result.orderId, sessionScope);
        setPixDeadline(createdAt + PIX_WINDOW_MS);
      }
      else resetCheckoutSession(sessionScope);
      if (result.status === "approved") finishReal();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Não foi possível gerar o Pix.");
    } finally {
      setSubmitting(false);
    }
  };

  // Quem sai do checkout com um Pix gerado e volta encontra o mesmo QR Code, enquanto ele não vence.
  const restoredScope = useRef<string | null>(null);
  useEffect(() => {
    if (!real || checking || pixOrder || lines.length === 0 || restoredScope.current === sessionScope) return;
    restoredScope.current = sessionScope;
    const saved = readPendingPix();
    if (!saved || saved.scope !== sessionScope) return;
    const deadline = saved.at + PIX_WINDOW_MS;
    let active = true;
    void (async () => {
      const { data } = await supabase.auth.getSession();
      if (!data.session || !active) return;
      try {
        const response = await fetch(`/api/mercadopago/order/${encodeURIComponent(saved.orderId)}`, {
          headers: { Authorization: `Bearer ${data.session.access_token}` },
          cache: "no-store",
        });
        const result = await response.json().catch(() => null);
        if (!active) return;
        if (!response.ok || !result?.status) { if (response.status === 404) forgetPendingPix(); return; }
        if (result.status === "pending") {
          setMethod("pix");
          setStep(1);
          setPixOrder(result as PixOrderResponse);
          setPixDeadline(deadline);
        } else {
          forgetPendingPix();
          if (result.status === "approved") finishReal();
        }
      } catch { /* Sem conexão: a pessoa ainda pode gerar o Pix de novo. */ }
    })();
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [real, checking, pixOrder, lines.length, sessionScope]);

  // Prazo de 5 minutos: ao acabar, a ordem é cancelada no Mercado Pago e o QR Code para de valer.
  useEffect(() => {
    if (!pixDeadline || pixOrder?.status !== "pending") return;
    const orderId = pixOrder.orderId;
    const expire = async () => {
      setPixExpired(true);
      forgetPendingPix();
      resetCheckoutSession(sessionScope);
      try {
        const { data } = await supabase.auth.getSession();
        const response = await fetch(`/api/mercadopago/order/${encodeURIComponent(orderId)}`, {
          method: "DELETE",
          headers: { Authorization: `Bearer ${data.session?.access_token ?? ""}` },
        });
        const result = await response.json().catch(() => null);
        if (response.ok && result?.status === "approved") { setPixExpired(false); setPixOrder(result as PixOrderResponse); finishReal(); return; }
      } catch { /* O Mercado Pago ainda vence a ordem sozinho em 30 minutos. */ }
      setPixOrder((current) => (current && current.orderId === orderId ? { ...current, status: "cancelled", qrCode: null, qrCodeBase64: null, ticketUrl: null } : current));
    };
    const remaining = pixDeadline - Date.now();
    if (remaining <= 0) { void expire(); return; }
    const timer = window.setTimeout(() => void expire(), remaining);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pixDeadline, pixOrder?.orderId, pixOrder?.status]);

  const startNewPix = () => {
    setPixOrder(null);
    setPixDeadline(null);
    setPixExpired(false);
    setError(null);
  };

  // Pix cancelado, recusado ou vencido não está mais "aguardando": o próximo é uma cobrança nova.
  const pixFailed = Boolean(pixOrder) && (pixExpired || (pixOrder!.status !== "pending" && pixOrder!.status !== "approved"));
  const retryPix = () => {
    startNewPix();
    if (acceptedTerms) void createPix();
  };

  // Acompanha o Pix até o Mercado Pago confirmar (o webhook também libera a compra).
  const pixOrderId = pixOrder?.status === "pending" ? pixOrder.orderId : null;
  useEffect(() => {
    if (!pixOrderId) return;
    let active = true;
    const timer = window.setInterval(async () => {
      const { data } = await supabase.auth.getSession();
      if (!data.session || !active) return;
      try {
        const response = await fetch(`/api/mercadopago/order/${encodeURIComponent(pixOrderId)}`, {
          headers: { Authorization: `Bearer ${data.session.access_token}` },
          cache: "no-store",
        });
        const result = await response.json().catch(() => null);
        if (!active || !response.ok || !result?.status) return;
        setPixOrder(result as PixOrderResponse);
        if (result.status !== "pending") { forgetPendingPix(); resetCheckoutSession(sessionScope); }
        if (result.status === "approved") finishReal();
      } catch { /* Uma falha pontual não interrompe o acompanhamento. */ }
    }, PIX_POLL_MS);
    return () => { active = false; window.clearInterval(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pixOrderId]);

  const copyPix = async () => {
    if (!pixOrder?.qrCode) return;
    try { await navigator.clipboard.writeText(pixOrder.qrCode); setCopied(true); window.setTimeout(() => setCopied(false), 2_000); } catch { /* Sem permissão de área de transferência. */ }
  };

  const confirm = async () => {
    setSubmitting(true);
    setError(null);
    try {
      const { data, error: sessionError } = await supabase.auth.getSession();
      if (sessionError || !data.session?.access_token) throw new Error("Entre na sua conta para continuar.");
      const response = await fetch("/api/development/purchases", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session.access_token}` },
        body: JSON.stringify({ items: lines.map(({ id, source }) => ({ id, source })) }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || result?.simulated !== true || !Array.isArray(result.projectIds) || !result.projectIds.length) throw new Error(result?.error || "Não foi possível concluir a compra.");
      setPurchased(lines);
      setProjectIds(result.projectIds);
      setStep(2);
      for (const item of lines) await removeFromCart(item);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Não foi possível concluir a compra.");
    } finally {
      setSubmitting(false);
    }
  };

  const summaryItems = step === 2 ? purchased : lines;
  const summaryUnknown = summaryItems.some(i => i.amountInCents === null);
  const summaryTotal = summaryItems.reduce((s, i) => s + (i.amountInCents ?? 0), 0);

  return (
    <MotionConfig>
    <main className="custom-scrollbar w-full flex-1 overflow-y-auto bg-background px-4 pb-24 pt-8 text-foreground sm:px-8 md:pt-10">
      <div className="relative mx-auto w-full max-w-6xl">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <Link href="/marketplace" className="-ml-2 inline-flex h-9 items-center gap-2 rounded-lg px-2 text-[13px] text-foreground/70 transition-colors hover:bg-foreground/5 hover:text-foreground">
            <ArrowLeft className="h-4 w-4" /> Marketplace
          </Link>
          <span className="inline-flex items-center gap-1.5 text-xs text-foreground/60"><ShieldCheck className="h-3.5 w-3.5 text-emerald-500" /> Ambiente seguro</span>
        </div>

        <h1 className="mt-4 text-3xl font-semibold tracking-[-0.03em]">{step === 2 ? "Pedido confirmado" : "Finalizar compra"}</h1>

        <Stepper step={step} />

        {(error || cartError) && step !== 2 && (
          <motion.p initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} role="alert" className="mt-6 rounded-lg border border-red-500/25 bg-red-500/[0.04] p-3 text-sm text-red-400">{error || cartError}</motion.p>
        )}

        <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_380px] lg:gap-10">
          <div className="min-w-0">
            <AnimatePresence mode="wait" initial={false}>
              {step === 0 && (
                <motion.section key="cart" initial={{ opacity: 0, x: -12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -12 }} transition={{ duration: 0.25, ease: EASE }}>
                  <SectionTitle n={1} title="Revise seus itens" desc="Confira o que está levando antes de seguir para o pagamento." />
                  {items.length === 0 ? (
                    <div className="mt-5 flex flex-col items-center rounded-xl border border-dashed border-surface-border px-6 py-14 text-center">
                      <span className="flex h-11 w-11 items-center justify-center rounded-full bg-foreground/[0.06] text-foreground/55"><ShoppingBag className="h-5 w-5" /></span>
                      <p className="mt-4 text-sm font-semibold">Seu carrinho está vazio</p>
                      <p className="mt-1 text-[13px] text-foreground/60">Escolha um site no Marketplace para começar.</p>
                      <Link href="/marketplace" className="mt-5 inline-flex h-9 items-center gap-1.5 rounded-lg bg-foreground px-4 text-[13px] font-medium text-background">Ver Marketplace <ArrowRight className="h-3.5 w-3.5" /></Link>
                    </div>
                  ) : (
                    <motion.ul layout className="mt-5 divide-y divide-surface-border overflow-hidden rounded-2xl border border-surface-border bg-surface">
                      <AnimatePresence initial={false}>
                        {items.map((item, i) => {
                          const line = lines.find(l => l.id === item.id && l.source === item.source);
                          const cover = line?.coverUrl ?? item.cover_url ?? null;
                          return (
                            <motion.li key={`${item.source}:${item.id}`} layout initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0, transition: { delay: i * 0.04, duration: 0.3, ease: EASE } }} exit={{ opacity: 0, height: 0, transition: { duration: 0.2 } }} className="flex items-center gap-4 p-4">
                              <div className="h-20 w-32 shrink-0 overflow-hidden rounded-xl bg-foreground/[0.06]">
                                {cover ? <ProgressiveImage src={cover} alt="" className="h-full w-full object-cover" /> : <div className="flex h-full items-center justify-center text-sm font-semibold uppercase text-foreground/15">{item.name.substring(0, 2)}</div>}
                              </div>
                              <div className="min-w-0 flex-1">
                                <p className="truncate text-sm font-medium">{item.name}</p>
                                <p className="mt-0.5 text-xs text-foreground/60">{item.source === "marketplace_template" ? "Template · entrega digital" : "Site da vitrine · sob consulta"}</p>
                              </div>
                              <div className="text-right">
                                <p className="text-sm font-medium tabular-nums">{checking && !line ? <span className="inline-block h-4 w-16 animate-pulse rounded bg-foreground/10" /> : line?.amountInCents != null ? money(line.amountInCents) : "Sob consulta"}</p>
                                <button type="button" onClick={() => void removeFromCart(item)} className="mt-1 inline-flex items-center gap-1 text-xs text-foreground/55 transition-colors hover:text-red-400">
                                  <Trash2 className="h-3 w-3" /> Remover
                                </button>
                              </div>
                            </motion.li>
                          );
                        })}
                      </AnimatePresence>
                    </motion.ul>
                  )}
                  {items.length > 0 && (
                    <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
                      <Link href="/marketplace" className="text-[13px] text-foreground/70 transition-colors hover:text-foreground">Continuar comprando</Link>
                      <button type="button" disabled={!canContinue} onClick={() => setStep(1)} className="group inline-flex h-11 items-center gap-2 rounded-lg bg-foreground px-5 text-sm font-medium text-background transition-opacity hover:opacity-90 disabled:opacity-40 lg:hidden">
                        Ir para pagamento <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                      </button>
                    </div>
                  )}
                </motion.section>
              )}

              {step === 1 && (
                <motion.section key="pay" initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -12 }} transition={{ duration: 0.25, ease: EASE }} className="space-y-10">
                  <div>
                    <SectionTitle n={2} title="Forma de pagamento" desc="Escolha como prefere pagar." />
                    <div role="radiogroup" aria-label="Forma de pagamento" className={`mt-5 grid grid-cols-1 gap-3 ${real ? "sm:grid-cols-2" : "sm:grid-cols-3"}`}>
                      {methods.map(m => {
                        const active = method === m.key;
                        const Icon = m.icon;
                        return (
                          <button key={m.key} type="button" role="radio" aria-checked={active} onClick={() => { if (!pixOrder) setMethod(m.key); }} disabled={Boolean(pixOrder) && m.key !== method} className={`relative flex flex-col items-start rounded-2xl border p-4 text-left transition-[border-color,background-color,box-shadow,opacity] disabled:cursor-not-allowed disabled:opacity-40 ${active ? "cursor-default border-foreground/50 bg-foreground/[0.05] shadow-[0_0_0_4px_rgba(255,255,255,0.04)]" : "cursor-pointer border-surface-border bg-surface enabled:hover:border-foreground/25"}`}>
                            <span className="flex w-full items-center justify-between">
                              <Icon className={`h-5 w-5 ${active ? "text-foreground" : "text-foreground/65"}`} />
                              <span className={`flex h-4 w-4 items-center justify-center rounded-full border transition-colors ${active ? "border-foreground bg-foreground" : "border-foreground/25"}`}>
                                <AnimatePresence>{active && <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }} className="h-1.5 w-1.5 rounded-full bg-background" />}</AnimatePresence>
                              </span>
                            </span>
                            <span className="mt-4 text-sm font-medium">{m.label}</span>
                            <span className="mt-0.5 text-xs text-foreground/60">{m.hint}</span>
                          </button>
                        );
                      })}
                    </div>
                    <div className="mt-4 flex items-start gap-3 rounded-2xl border border-[#00b1ea]/20 bg-[#00b1ea]/[0.05] p-4">
                      <Lock className="mt-0.5 h-4 w-4 shrink-0 text-foreground/55" />
                      <p className="text-[13px] leading-relaxed text-foreground/70">
                        Você conclui o pagamento no ambiente seguro do <span className="font-medium text-[#00b1ea]">Mercado Pago</span>. A Susanoo não armazena dados de cartão.
                      </p>
                    </div>

                    {payment && method === "pix" && (
                      <div className="mt-3 flex items-start gap-3 rounded-2xl border border-surface-border bg-surface p-4">
                        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" aria-hidden="true" />
                        <p className="text-[13px] leading-relaxed text-foreground/70">
                          {payment.pixReceiverName
                            ? <>No app do seu banco vai aparecer <strong className="font-medium text-foreground">{payment.pixReceiverName}</strong>, responsável pelos pagamentos da Susanoo.</>
                            : "No app do seu banco vai aparecer o nome da pessoa responsável pelos pagamentos da Susanoo, e não “Susanoo”. Isso é esperado."}
                        </p>
                      </div>
                    )}

                    {real && (!pixOrder || pixFailed) && <TermsCheckbox checked={acceptedTerms} onChange={setAcceptedTerms} />}

                    {real && method === "pix" && pixOrder && (
                      <PixPanel order={pixOrder} copied={copied} onCopy={() => void copyPix()} amount={money(chargeCents)} deadline={pixDeadline} expired={pixExpired} onRetry={retryPix} />
                    )}
                    {real && method === "card" && payment && chargeCents < CARD_MIN_AMOUNT_IN_CENTS && (
                      <p role="status" className="mt-4 rounded-2xl border border-amber-500/20 bg-amber-500/[0.06] px-4 py-3 text-[13px] text-amber-200/90">
                        O cartão aceita compras a partir de {money(CARD_MIN_AMOUNT_IN_CENTS)}. Para este valor, pague com Pix.
                      </p>
                    )}
                    {real && method === "card" && payment && chargeCents >= CARD_MIN_AMOUNT_IN_CENTS && acceptedTerms && (
                      <div className="mt-4">
                        <MercadoPagoCardBrick
                          compact
                          amountInCents={chargeCents}
                          diagnosticsEnabled={payment.brickDiagnosticsEnabled}
                          isSandbox={payment.isSandbox}
                          serviceId="marketplace-cart"
                          cartItems={cartIds}
                          sessionScope={sessionScope}
                          onStatusChange={(status) => { if (status === "approved") finishReal(); }}
                        />
                      </div>
                    )}
                  </div>

                  <div>
                    <SectionTitle n={3} title="Depois da compra" desc="O que acontece a partir daqui." />
                    <ol className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
                      {[
                        ["Projeto criado", "O site aparece em Minhas compras na hora."],
                        ["Briefing pelo chat", "A equipe pede logo, textos e referências."],
                        ["Acompanhamento", "Cada etapa fica visível no Progresso integrado."],
                      ].map(([t, d], i) => (
                        <motion.li key={t} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 + i * 0.06 }} className="rounded-2xl border border-surface-border bg-surface p-4">
                          <span className="text-xs tabular-nums text-accent">0{i + 1}</span>
                          <p className="mt-1 text-sm font-medium">{t}</p>
                          <p className="mt-0.5 text-xs leading-relaxed text-foreground/60">{d}</p>
                        </motion.li>
                      ))}
                    </ol>
                  </div>

                  <button type="button" onClick={() => { setStep(0); startNewPix(); }} className="inline-flex items-center gap-1.5 text-[13px] text-foreground/70 transition-colors hover:text-foreground">
                    <ArrowLeft className="h-3.5 w-3.5" /> Voltar ao carrinho
                  </button>
                </motion.section>
              )}

              {step === 2 && (
                <motion.section key="done" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35, ease: EASE }}>
                  <div className="relative overflow-hidden rounded-2xl border border-surface-border bg-surface p-6 sm:p-8">
                    <div aria-hidden="true" className="pointer-events-none absolute -right-24 -top-24 h-64 w-64 rounded-full bg-emerald-500/10 blur-3xl" />
                    <AnimatedCheck />
                    <h2 className="mt-5 text-xl font-semibold tracking-[-0.01em]">Tudo certo! Seu pedido foi registrado.</h2>
                    <p className="mt-2 max-w-lg text-sm leading-relaxed text-foreground/70">
                      {purchased.length === 1 ? `${purchased[0]!.name} já está` : `Seus ${purchased.length} sites já estão`} em Minhas compras. A equipe vai entrar em contato pelo chat para começar o briefing.
                    </p>
                    <div className="mt-6 flex flex-wrap gap-2">
                      {!projectIds.length ? (
                        <Link href="/projects" className="group inline-flex h-10 items-center gap-1.5 rounded-lg bg-accent px-4 text-sm font-medium text-white transition-opacity hover:opacity-90">
                          Ver em Minhas compras <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                        </Link>
                      ) : <>
                      <Link href={`/timeline?project=${projectIds[0]}`} className="group inline-flex h-10 items-center gap-1.5 rounded-lg bg-accent px-4 text-sm font-medium text-white transition-opacity hover:opacity-90">
                        Acompanhar projeto <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                      </Link>
                      <Link href={`/projects/${projectIds[0]}/customize`} className="inline-flex h-10 items-center gap-1.5 rounded-lg px-4 text-sm ring-1 ring-surface-border transition-colors hover:bg-foreground/5">
                        <PenLine className="h-4 w-4" /> Personalizar site
                      </Link>
                      <Link href="/projects" className="inline-flex h-10 items-center px-3 text-sm text-foreground/70 transition-colors hover:text-foreground">Minhas compras</Link>
                      </>}
                    </div>
                  </div>

                  <section className="mt-10">
                    <h3 className="mb-5 text-lg font-semibold">O que você pode fazer agora</h3>
                    <BuyerGuide projectId={projectIds[0]} />
                  </section>

                  <div className="mt-10">
                    <p className="text-[13px] text-foreground/60">Próximas etapas</p>
                    <ol className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-5">
                      {PROCESS_STAGES.map((stage, i) => (
                        <motion.li key={stage.label} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3 + i * 0.07 }}>
                          <div className={`h-1 rounded-full ${i === 0 ? "bg-accent" : "bg-foreground/10"}`} />
                          <p className={`mt-2 text-[13px] ${i === 0 ? "text-foreground" : "text-foreground/60"}`}>{stage.label}</p>
                          <p className="mt-0.5 hidden text-xs leading-relaxed text-foreground/50 sm:block">{stage.what}</p>
                        </motion.li>
                      ))}
                    </ol>
                  </div>
                </motion.section>
              )}
            </AnimatePresence>
          </div>

          {/* Resumo do pedido */}
          {(items.length > 0 || step === 2) && (
            <aside className="lg:sticky lg:top-6 lg:self-start">
              <motion.div layout className="relative overflow-hidden rounded-2xl border border-surface-border bg-surface shadow-[0_24px_60px_-30px_rgba(0,0,0,0.6)]">
                <div className="border-b border-surface-border p-5">
                  <p className="text-sm font-medium">Resumo do pedido</p>
                  <p className="mt-0.5 text-xs text-foreground/60">{summaryItems.length} {summaryItems.length === 1 ? "item" : "itens"}</p>
                </div>
                <ul className="max-h-56 space-y-3 overflow-y-auto p-5">
                  {summaryItems.map(item => (
                    <li key={`${item.source}:${item.id}`} className="flex items-center gap-3">
                      <div className="h-10 w-14 shrink-0 overflow-hidden rounded-md bg-foreground/[0.05]">
                        {item.coverUrl && <ProgressiveImage src={item.coverUrl} alt="" className="h-full w-full object-cover" />}
                      </div>
                      <span className="min-w-0 flex-1 truncate text-[13px]">{item.name}</span>
                      <span className="text-[13px] tabular-nums text-foreground/70">{item.amountInCents != null ? money(item.amountInCents) : "—"}</span>
                    </li>
                  ))}
                  {checking && !summaryItems.length && <li className="h-10 animate-pulse rounded-md bg-foreground/[0.05]" />}
                </ul>
                <dl className="space-y-2 border-t border-surface-border p-5 text-[13px]">
                  <div className="flex justify-between text-foreground/70"><dt>Subtotal</dt><dd className="tabular-nums">{summaryUnknown ? "A definir" : money(summaryTotal)}</dd></div>
                  {step >= 1 && <div className="flex justify-between text-foreground/70"><dt>Forma de pagamento</dt><dd>{methods.find(m => m.key === method)?.label}</dd></div>}
                  <div className="flex items-baseline justify-between pt-2">
                    <dt className="text-sm font-medium">Total</dt>
                    <dd className="text-2xl font-semibold tabular-nums tracking-[-0.02em]">
                      <AnimatePresence mode="popLayout" initial={false}>
                        <motion.span key={summaryUnknown ? "u" : summaryTotal} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} className="inline-block">
                          {summaryUnknown ? "A definir" : money(summaryTotal)}
                        </motion.span>
                      </AnimatePresence>
                    </dd>
                  </div>
                  {summaryUnknown && step !== 2 && <p className="text-xs leading-relaxed text-amber-500/90">{real ? "Projetos da vitrine são sob consulta e não entram no pagamento. Remova-os e fale com a equipe pelo chat." : "Há itens sob consulta. O valor final é combinado com a equipe pelo chat."}</p>}
                </dl>

                {step !== 2 && (
                  <div className="border-t border-surface-border p-5">
                    {step === 0 ? (
                      <button type="button" disabled={!canContinue} onClick={() => setStep(1)} className="group flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-foreground text-sm font-semibold text-background transition-[opacity,transform] hover:opacity-90 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-40">
                        {checking ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                        {checking ? "Conferindo itens…" : "Ir para pagamento"}
                        {!checking && <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />}
                      </button>
                    ) : real && method === "card" ? (
                      <p className="flex items-center justify-center gap-2 text-center text-[13px] text-foreground/70"><CreditCard className="h-4 w-4" /> {acceptedTerms ? "Preencha o cartão e toque em Pagar." : "Aceite os termos para abrir o cartão."}</p>
                    ) : real ? (
                      <button type="button" disabled={submitting || !canContinue || !acceptedTerms || (Boolean(pixOrder) && !pixFailed)} onClick={() => { if (pixFailed) retryPix(); else void createPix(); }} className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-foreground text-sm font-semibold text-background transition-[opacity,transform] hover:opacity-90 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-40">
                        {submitting || (pixOrder && !pixFailed) ? <Loader2 className="h-4 w-4 animate-spin" /> : <QrCode className="h-4 w-4" />}
                        {submitting ? "Gerando Pix…" : pixFailed ? "Gerar novo Pix" : pixOrder ? "Aguardando pagamento…" : `Gerar Pix de ${money(chargeCents)}`}
                      </button>
                    ) : (
                      <button type="button" disabled={submitting || !canContinue} onClick={() => void confirm()} className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-foreground text-sm font-semibold text-background transition-[opacity,transform] hover:opacity-90 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-40">
                        {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Lock className="h-4 w-4" />}
                        {submitting ? "Confirmando…" : summaryUnknown ? "Confirmar pedido" : `Pagar ${money(summaryTotal)}`}
                      </button>
                    )}
                    <p className="mt-3 text-center text-[11px] leading-relaxed text-foreground/50">{!real ? "Ambiente de testes: nenhum valor é cobrado." : payment?.isSandbox ? `Ambiente de teste do Mercado Pago: cobrança fixa de ${money(SANDBOX_AMOUNT_IN_CENTS)}.` : "O valor só é cobrado depois que você confirma no Mercado Pago."}</p>
                  </div>
                )}

                <div className="space-y-2.5 border-t border-surface-border bg-background/40 p-5">
                  <MercadoPagoBadge />
                  <span className="flex items-center gap-1.5 text-xs text-foreground/60"><RotateCcw className="h-3 w-3" /> 7 dias para desistir, com reembolso total</span>
                  <span className="flex items-center gap-1.5 text-xs text-foreground/60"><MessageSquareText className="h-3 w-3" /> Suporte pelo chat durante todo o projeto</span>
                </div>
              </motion.div>
            </aside>
          )}
        </div>
      </div>
    </main>
    </MotionConfig>
  );
}

function TermsCheckbox({ checked, onChange }: { checked: boolean; onChange: (checked: boolean) => void }) {
  const link = "font-medium text-foreground underline underline-offset-2";
  return (
    <label className="mt-4 flex cursor-pointer items-start gap-3 rounded-2xl border border-surface-border bg-surface p-4 text-[13px] leading-relaxed text-foreground/75 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent">
      <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} className="peer sr-only" />
      <span aria-hidden="true" className="mt-px flex h-5 w-5 shrink-0 items-center justify-center rounded-md border border-foreground/40 text-transparent transition-colors peer-checked:border-foreground peer-checked:bg-foreground peer-checked:text-background"><Check className="h-3.5 w-3.5" /></span>
      <span>
        Li e aceito os <Link href="/termos" target="_blank" className={link}>Termos de Serviço</Link> e a <Link href="/privacidade" target="_blank" className={link}>Política de Privacidade</Link>. Tenho 18 anos ou mais, ou tenho 16 ou 17 e a autorização de um responsável para esta compra.
        <span className="mt-2 block text-foreground/65">Em resumo: você pode desistir em até 7 dias e receber tudo de volta. Depois da entrega, são 7 dias de ajustes grátis e correção de erros sem custo. Hospedagem e domínio não estão incluídos no preço do site. Pagamentos feitos fora da Susanoo não têm essas proteções.</span>
      </span>
    </label>
  );
}

function SectionTitle({ n, title, desc }: { n: number; title: string; desc: string }) {
  return (
    <div className="flex items-start gap-3">
      <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-foreground/[0.07] text-xs tabular-nums text-foreground/60">{n}</span>
      <div>
        <h2 className="text-base font-semibold">{title}</h2>
        <p className="mt-0.5 text-[13px] text-foreground/65">{desc}</p>
      </div>
    </div>
  );
}

function Stepper({ step }: { step: Step }) {
  return (
    <ol aria-label="Etapas da compra" className="mt-6 flex items-center gap-3">
      {STEPS.map((label, i) => {
        const done = i < step || step === 2;
        const current = i === step && step !== 2;
        return (
          <li key={label} aria-current={current ? "step" : undefined} className="flex flex-1 items-center gap-3 last:flex-none">
            <span className="flex items-center gap-2.5">
              <motion.span
                animate={{ backgroundColor: done ? "rgb(16 185 129)" : current ? "var(--accent)" : "rgba(127,127,127,0.15)" }}
                transition={{ duration: 0.3 }}
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-medium text-white"
              >
                {done ? <Check className="h-3.5 w-3.5" /> : <span className={current ? "" : "text-foreground/65"}>{i + 1}</span>}
              </motion.span>
              <span className={`hidden text-sm sm:inline ${current ? "font-medium text-foreground" : done ? "text-foreground/70" : "text-foreground/55"}`}>{label}</span>
            </span>
            {i < STEPS.length - 1 && (
              <span className="relative h-px flex-1 overflow-hidden bg-surface-border">
                <motion.span className="absolute inset-y-0 left-0 bg-emerald-500" initial={false} animate={{ width: i < step ? "100%" : "0%" }} transition={{ duration: 0.45, ease: EASE }} />
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}

function AnimatedCheck() {
  return (
    <motion.span initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: "spring", stiffness: 320, damping: 18 }} className="relative flex h-14 w-14 items-center justify-center rounded-full bg-emerald-500/15">
      <svg viewBox="0 0 24 24" className="h-7 w-7 text-emerald-500" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <motion.path d="M5 12.5l4.5 4.5L19 7.5" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ delay: 0.2, duration: 0.45, ease: EASE }} />
      </svg>
    </motion.span>
  );
}

const PENDING_PIX_KEY = "susanoo_pending_pix";
const PENDING_PIX_MAX_AGE_MS = 24 * 60 * 60 * 1000;

const PIX_WINDOW_MS = 5 * 60 * 1000;

function rememberPendingPix(orderId: string, scope: string): number {
  // Reaproveitar a mesma ordem (clique repetido) mantém o horário original.
  const previous = readPendingPix();
  const at = previous && previous.orderId === orderId ? previous.at : Date.now();
  try { localStorage.setItem(PENDING_PIX_KEY, JSON.stringify({ orderId, scope, at })); } catch { /* Armazenamento indisponível. */ }
  return at;
}

/** Depois que um Pix vence ou falha, o próximo precisa de uma ordem nova no Mercado Pago. */
function resetCheckoutSession(scope: string) {
  try { sessionStorage.removeItem(`susanoo_mp_checkout_marketplace-cart_${scope}`); } catch { /* Armazenamento indisponível. */ }
}

function forgetPendingPix() {
  try { localStorage.removeItem(PENDING_PIX_KEY); } catch { /* Armazenamento indisponível. */ }
}

function readPendingPix(): { orderId: string; scope: string; at: number } | null {
  try {
    const raw = localStorage.getItem(PENDING_PIX_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { orderId?: unknown; scope?: unknown; at?: unknown };
    if (typeof parsed.orderId !== "string" || typeof parsed.scope !== "string" || typeof parsed.at !== "number" || Date.now() - parsed.at > PENDING_PIX_MAX_AGE_MS) {
      forgetPendingPix();
      return null;
    }
    return { orderId: parsed.orderId, scope: parsed.scope, at: parsed.at };
  } catch {
    return null;
  }
}

function hashIds(ids: string[]): string {
  let hash = 0;
  for (const char of ids.join("|")) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return hash.toString(36);
}

/** Uma sessão por carrinho/valor: repetir o clique reaproveita o mesmo pedido. */
function checkoutSessionFor(scope: string): string {
  const key = `susanoo_mp_checkout_marketplace-cart_${scope}`;
  const existing = sessionStorage.getItem(key);
  if (existing) return existing;
  const created = crypto.randomUUID();
  sessionStorage.setItem(key, created);
  return created;
}

function PixPanel({ order, copied, onCopy, amount, deadline, expired, onRetry }: { order: PixOrderResponse; copied: boolean; onCopy: () => void; amount: string; deadline: number | null; expired: boolean; onRetry: () => void }) {
  const failed = expired || (order.status !== "pending" && order.status !== "approved");
  const remaining = useCountdown(failed ? null : deadline);
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3, ease: EASE }} className="mt-4 rounded-2xl border border-surface-border bg-surface p-5 sm:p-6">
      <div className="flex flex-col gap-6 sm:flex-row sm:items-start">
        <div className="mx-auto flex h-48 w-48 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-white p-2 sm:mx-0">
          {failed
            ? <QrCode className="h-10 w-10 text-neutral-300" aria-hidden="true" />
            : order.qrCodeBase64
            // eslint-disable-next-line @next/next/no-img-element
            ? <img src={`data:image/png;base64,${order.qrCodeBase64}`} alt="QR Code do Pix" className="h-full w-full" />
            : <Loader2 className="h-6 w-6 animate-spin text-neutral-400" aria-label="Gerando QR Code" />}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-medium">{expired ? "Pix expirado" : failed ? "Pix não concluído" : "Pague com Pix"}</p>
            {remaining !== null && (
              <span className={`rounded-full px-2.5 py-1 text-xs font-semibold tabular-nums ${remaining <= 60_000 ? "bg-red-500/10 text-red-400" : "bg-foreground/[0.06] text-foreground/70"}`} aria-live="off">
                Expira em {formatRemaining(remaining)}
              </span>
            )}
          </div>
          <p className="mt-1 text-[13px] leading-relaxed text-foreground/65">
            {failed
              ? expired
                ? "O prazo de 5 minutos acabou e este QR Code não vale mais. Gere um novo para pagar."
                : "O Mercado Pago não confirmou este Pix. Gere um novo para tentar de novo."
              : `Abra o app do seu banco, escaneie o QR Code ou use o Pix copia e cola. Valor: ${amount}.`}
          </p>
          {failed && (
            <button type="button" onClick={onRetry} className="mt-4 inline-flex h-9 items-center gap-1.5 rounded-lg bg-foreground px-3.5 text-[13px] font-medium text-background transition-opacity hover:opacity-90">
              <RotateCcw className="h-3.5 w-3.5" /> Gerar novo Pix
            </button>
          )}
          {!failed && (
            <>
              <div className="mt-4 rounded-lg border border-surface-border bg-background/60 p-3 font-mono text-[11px] leading-relaxed text-foreground/70 break-all">
                {order.qrCode ?? "Código sendo preparado pelo Mercado Pago."}
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button type="button" onClick={onCopy} disabled={!order.qrCode} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-foreground px-3.5 text-[13px] font-medium text-background transition-opacity hover:opacity-90 disabled:opacity-40">
                  {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />} {copied ? "Copiado" : "Copiar código"}
                </button>
                {order.ticketUrl && (
                  <a href={order.ticketUrl} target="_blank" rel="noreferrer" className="inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-[13px] ring-1 ring-surface-border transition-colors hover:bg-foreground/5">
                    Abrir no Mercado Pago <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                )}
              </div>
              <p className="mt-4 flex items-center gap-2 text-xs text-foreground/60">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-accent" /> Aguardando a confirmação do pagamento. Esta tela atualiza sozinha.
              </p>
            </>
          )}
        </div>
      </div>
    </motion.div>
  );
}

function useCountdown(deadline: number | null): number | null {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!deadline) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [deadline]);
  return deadline ? Math.max(0, deadline - now) : null;
}

function formatRemaining(ms: number): string {
  const total = Math.ceil(ms / 1000);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}
