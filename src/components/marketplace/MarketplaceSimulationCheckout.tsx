"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import { ArrowLeft, ArrowRight, Barcode, Check, CreditCard, Loader2, Lock, MessageSquareText, PenLine, QrCode, RotateCcw, ShieldCheck, ShoppingBag, Trash2 } from "lucide-react";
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

export function MarketplaceSimulationCheckout() {
  const { items, cartError, removeFromCart } = useCart();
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
  const canContinue = !checking && !error && !cartError && lines.length > 0;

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
      <div aria-hidden="true" className="pointer-events-none fixed left-1/2 top-0 h-[420px] w-[900px] -translate-x-1/2 bg-[radial-gradient(ellipse_at_top,color-mix(in_srgb,var(--accent)_22%,transparent),transparent_65%)]" />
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
                    <div role="radiogroup" aria-label="Forma de pagamento" className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
                      {METHODS.map(m => {
                        const active = method === m.key;
                        const Icon = m.icon;
                        return (
                          <button key={m.key} type="button" role="radio" aria-checked={active} onClick={() => setMethod(m.key)} className={`relative flex flex-col items-start rounded-2xl border p-4 text-left transition-[border-color,background-color,box-shadow] ${active ? "border-accent/60 bg-accent/[0.08] shadow-[0_0_0_4px_color-mix(in_srgb,var(--accent)_12%,transparent)]" : "border-surface-border bg-surface hover:border-foreground/25"}`}>
                            <span className="flex w-full items-center justify-between">
                              <Icon className={`h-5 w-5 ${active ? "text-accent" : "text-foreground/65"}`} />
                              <span className={`flex h-4 w-4 items-center justify-center rounded-full border transition-colors ${active ? "border-accent bg-accent" : "border-foreground/25"}`}>
                                <AnimatePresence>{active && <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }} className="h-1.5 w-1.5 rounded-full bg-white" />}</AnimatePresence>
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

                  <button type="button" onClick={() => setStep(0)} className="inline-flex items-center gap-1.5 text-[13px] text-foreground/70 transition-colors hover:text-foreground">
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
                      <Link href={`/timeline?project=${projectIds[0]}`} className="group inline-flex h-10 items-center gap-1.5 rounded-lg bg-accent px-4 text-sm font-medium text-white transition-opacity hover:opacity-90">
                        Acompanhar projeto <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                      </Link>
                      <Link href={`/projects/${projectIds[0]}/customize`} className="inline-flex h-10 items-center gap-1.5 rounded-lg px-4 text-sm ring-1 ring-surface-border transition-colors hover:bg-foreground/5">
                        <PenLine className="h-4 w-4" /> Personalizar site
                      </Link>
                      <Link href="/projects" className="inline-flex h-10 items-center px-3 text-sm text-foreground/70 transition-colors hover:text-foreground">Minhas compras</Link>
                    </div>
                  </div>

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
                <div aria-hidden="true" className="h-1 bg-gradient-to-r from-accent via-fuchsia-500 to-[#00b1ea]" />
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
                  {step >= 1 && <div className="flex justify-between text-foreground/70"><dt>Forma de pagamento</dt><dd>{METHODS.find(m => m.key === method)!.label}</dd></div>}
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
                  {summaryUnknown && step !== 2 && <p className="text-xs leading-relaxed text-amber-500/90">Há itens sob consulta. O valor final é combinado com a equipe pelo chat.</p>}
                </dl>

                {step !== 2 && (
                  <div className="border-t border-surface-border p-5">
                    {step === 0 ? (
                      <button type="button" disabled={!canContinue} onClick={() => setStep(1)} className="group flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-b from-accent to-[color-mix(in_srgb,var(--accent)_80%,black)] text-sm font-medium text-white shadow-[0_8px_24px_-8px_var(--accent)] transition-[filter,transform] hover:brightness-110 active:scale-[0.99] disabled:opacity-40 disabled:shadow-none">
                        {checking ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                        {checking ? "Conferindo itens…" : "Ir para pagamento"}
                        {!checking && <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />}
                      </button>
                    ) : (
                      <button type="button" disabled={submitting || !canContinue} onClick={() => void confirm()} className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-b from-accent to-[color-mix(in_srgb,var(--accent)_80%,black)] text-sm font-medium text-white shadow-[0_8px_24px_-8px_var(--accent)] transition-[filter,transform] hover:brightness-110 active:scale-[0.99] disabled:opacity-40 disabled:shadow-none">
                        {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Lock className="h-4 w-4" />}
                        {submitting ? "Confirmando…" : summaryUnknown ? "Confirmar pedido" : `Pagar ${money(summaryTotal)}`}
                      </button>
                    )}
                    <p className="mt-3 text-center text-[11px] leading-relaxed text-foreground/50">Ambiente de testes: nenhum valor é cobrado.</p>
                  </div>
                )}

                <div className="space-y-2.5 border-t border-surface-border bg-background/40 p-5">
                  <MercadoPagoBadge />
                  <span className="flex items-center gap-1.5 text-xs text-foreground/60"><RotateCcw className="h-3 w-3" /> Garantia de 7 dias</span>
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
