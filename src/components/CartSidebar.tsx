"use client";
import { ProgressiveImage } from "@/components/ui/progressive-image";
import { useEffect } from "react";
import Link from "next/link";
import { useCart } from "./CartContext";
import { ArrowRight, CalendarCheck, Code2, Lock, MessageSquareText, RotateCcw, ShoppingBag, X } from "lucide-react";
import { motion, AnimatePresence, MotionConfig } from "framer-motion";
import { useRouter } from "next/navigation";

const EASE = [0.22, 1, 0.36, 1] as const;
const brl = (value: number) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export function CartSidebar() {
  const router = useRouter();
  const { items, removeFromCart, isCartOpen, setIsCartOpen, cartError } = useCart();

  const hasUnpricedItems = items.some((item) => item.price === null);
  const total = items.reduce((acc, item) => acc + (item.price ?? 0), 0);

  useEffect(() => {
    if (!isCartOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setIsCartOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isCartOpen, setIsCartOpen]);

  const handleCheckout = () => {
    setIsCartOpen(false);
    router.push("/dashboard/checkout");
  };

  return (
    <MotionConfig>
    <AnimatePresence>
      {isCartOpen && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[999] bg-black/60 backdrop-blur-[2px]"
            onClick={() => setIsCartOpen(false)}
          />
          <motion.aside
            role="dialog"
            aria-modal="true"
            aria-label="Carrinho"
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ type: "spring", damping: 34, stiffness: 340 }}
            className="fixed right-0 top-0 z-[1000] flex h-full w-full flex-col overflow-hidden border-l border-surface-border bg-background text-foreground shadow-[-24px_0_60px_rgba(0,0,0,0.35)] md:w-[420px]"
          >
            <div aria-hidden="true" className="pointer-events-none absolute -top-32 right-[-20%] h-72 w-72 rounded-full bg-accent/20 blur-[90px]" />
            <header className="relative flex h-16 shrink-0 items-center justify-between border-b border-surface-border px-5">
              <h2 className="flex items-center gap-2.5 text-base font-semibold">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent/15 text-accent"><ShoppingBag className="h-4 w-4" /></span>
                Seu carrinho
                <AnimatePresence mode="popLayout" initial={false}>
                  <motion.span key={items.length} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} className="rounded-full bg-foreground/[0.08] px-2 py-0.5 text-xs font-medium tabular-nums text-foreground/60">{items.length}</motion.span>
                </AnimatePresence>
              </h2>
              <button onClick={() => setIsCartOpen(false)} aria-label="Fechar carrinho" className="flex h-9 w-9 items-center justify-center rounded-lg text-foreground/65 transition-colors hover:bg-foreground/5 hover:text-foreground">
                <X className="h-4 w-4" />
              </button>
            </header>

            {cartError && <p role="alert" className="mx-5 mt-4 rounded-lg border border-red-500/20 p-3 text-xs text-red-400">{cartError}</p>}

            {items.length === 0 ? (
              <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }} className="flex flex-1 flex-col items-center justify-center p-8 text-center">
                <span className="flex h-12 w-12 items-center justify-center rounded-full bg-foreground/[0.06] text-foreground/55"><ShoppingBag className="h-5 w-5" /></span>
                <p className="mt-4 text-sm font-semibold">Seu carrinho está vazio</p>
                <p className="mt-1 max-w-[16rem] text-[13px] text-foreground/60">Os sites e templates que você adicionar aparecem aqui.</p>
                <Link href="/marketplace" onClick={() => setIsCartOpen(false)} className="mt-5 inline-flex h-9 items-center gap-1.5 rounded-lg bg-foreground px-4 text-[13px] font-medium text-background">
                  Explorar Marketplace <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </motion.div>
            ) : (
              <>
                <div className="custom-scrollbar relative flex-1 overflow-y-auto p-4">
                <motion.ul layout className="space-y-2.5">
                  <AnimatePresence initial={false}>
                    {items.map((item, i) => (
                      <motion.li
                        key={`${item.source}:${item.id}`}
                        layout
                        initial={{ opacity: 0, x: 16 }}
                        animate={{ opacity: 1, x: 0, transition: { delay: 0.08 + i * 0.04, duration: 0.3, ease: EASE } }}
                        exit={{ opacity: 0, x: 24, transition: { duration: 0.18 } }}
                        className="group flex items-center gap-3 rounded-2xl border border-surface-border bg-surface p-2.5 shadow-[0_1px_0_rgba(255,255,255,0.03)_inset] transition-colors hover:border-foreground/20"
                      >
                        <div className="h-16 w-24 shrink-0 overflow-hidden rounded-xl bg-foreground/[0.06]">
                          {item.cover_url ? (
                            <ProgressiveImage src={item.cover_url} alt="" className="h-full w-full object-cover" />
                          ) : (
                            <div className="flex h-full items-center justify-center text-xs font-semibold uppercase text-foreground/20">{item.name.substring(0, 2)}</div>
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium">{item.name}</p>
                          <span className={`mt-1 inline-flex rounded-md px-1.5 py-0.5 text-[11px] ${item.source === "marketplace_template" ? "bg-sky-500/10 text-sky-400" : "bg-accent/10 text-accent"}`}>{item.source === "marketplace_template" ? "Template" : "Site da vitrine"}</span>
                        </div>
                        <div className="text-right">
                          <p className="text-sm tabular-nums">{item.price === null ? <span className="text-foreground/65">Sob consulta</span> : brl(item.price)}</p>
                          <button onClick={() => void removeFromCart(item)} aria-label={`Remover ${item.name}`} className="mt-0.5 text-xs text-foreground/50 transition-colors hover:text-red-400">
                            Remover
                          </button>
                        </div>
                      </motion.li>
                    ))}
                  </AnimatePresence>
                </motion.ul>

                <div className="mt-6 rounded-2xl border border-dashed border-surface-border p-4">
                  <p className="text-[13px] font-medium">Incluso na sua compra</p>
                  <ul className="mt-3 space-y-2.5">
                    {[
                      [Code2, "Código-fonte completo do site"],
                      [MessageSquareText, "Briefing e suporte pelo chat"],
                      [CalendarCheck, "Acompanhamento de cada etapa"],
                      [RotateCcw, "Garantia de 7 dias"],
                    ].map(([Icon, label], i) => {
                      const I = Icon as typeof Code2;
                      return (
                        <motion.li key={label as string} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2 + i * 0.05 }} className="flex items-center gap-2.5 text-[13px] text-foreground/60">
                          <span className="flex h-6 w-6 items-center justify-center rounded-md bg-foreground/[0.06] text-foreground/65"><I className="h-3.5 w-3.5" /></span>
                          {label as string}
                        </motion.li>
                      );
                    })}
                  </ul>
                </div>
                </div>

                <footer className="relative shrink-0 space-y-4 border-t border-surface-border bg-surface p-5">
                  <dl className="space-y-1.5 text-[13px]">
                    <div className="flex justify-between text-foreground/70"><dt>Subtotal</dt><dd className="tabular-nums">{hasUnpricedItems ? "A definir" : brl(total)}</dd></div>
                    <div className="flex items-baseline justify-between">
                      <dt className="text-sm font-medium">Total</dt>
                      <dd className="text-xl font-semibold tabular-nums tracking-[-0.02em]">{hasUnpricedItems ? "A definir" : brl(total)}</dd>
                    </div>
                    {hasUnpricedItems && <p className="pt-1 text-xs text-foreground/60">Itens sob consulta têm o valor combinado pelo chat.</p>}
                  </dl>
                  <div className="space-y-2">
                    <motion.button whileTap={{ scale: 0.99 }} onClick={handleCheckout} className="group relative flex h-12 w-full items-center justify-center gap-2 overflow-hidden rounded-xl bg-gradient-to-b from-accent to-[color-mix(in_srgb,var(--accent)_80%,black)] text-sm font-medium text-white shadow-[0_8px_24px_-8px_var(--accent)] transition-[filter] hover:brightness-110">
                      Finalizar compra <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                    </motion.button>
                    <button onClick={() => setIsCartOpen(false)} className="flex h-10 w-full items-center justify-center rounded-xl text-[13px] text-foreground/60 transition-colors hover:bg-foreground/5 hover:text-foreground">
                      Continuar comprando
                    </button>
                  </div>
                  <p className="flex items-center justify-center gap-1.5 text-[11px] text-foreground/55">
                    <Lock className="h-3 w-3" /> Pagamento processado pelo <span className="font-semibold text-[#00b1ea]">Mercado Pago</span>
                  </p>
                </footer>
              </>
            )}
          </motion.aside>
        </>
      )}
    </AnimatePresence>
    </MotionConfig>
  );
}
