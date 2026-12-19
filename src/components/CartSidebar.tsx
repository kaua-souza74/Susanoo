"use client";
import { ProgressiveImage } from "@/components/ui/progressive-image";
import { useEffect } from "react";
import Link from "next/link";
import { useCart } from "./CartContext";
import { ArrowRight, Lock, ShoppingCart, Trash2, X } from "lucide-react";
import { motion, AnimatePresence, MotionConfig } from "framer-motion";
import { useRouter } from "next/navigation";
import { rememberPostAuthPath } from "@/lib/post-auth";
import { supabase } from "@/lib/supabase";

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

  const handleCheckout = async () => {
    const session = await supabase.auth.getSession().then(({ data }) => data.session).catch(() => null);
    setIsCartOpen(false);
    if (!session) {
      rememberPostAuthPath("/dashboard/checkout");
      router.push("/login");
      return;
    }
    router.push("/dashboard/checkout");
  };

  return (
    <MotionConfig reducedMotion="user">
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
            className="fixed right-0 top-0 z-[1000] flex h-full w-full flex-col overflow-hidden border-l border-surface-border bg-background text-foreground shadow-[-24px_0_60px_rgba(0,0,0,0.35)] md:w-[400px]"
          >
            <header className="flex h-16 shrink-0 items-center justify-between border-b border-surface-border px-5">
              <h2 className="flex items-center gap-2.5 text-base font-semibold">
                <ShoppingCart className="h-5 w-5" />
                Carrinho
                {items.length > 0 && <span className="text-sm font-normal tabular-nums text-foreground/50">({items.length})</span>}
              </h2>
              <button onClick={() => setIsCartOpen(false)} aria-label="Fechar carrinho" className="flex h-9 w-9 items-center justify-center rounded-lg text-foreground/65 transition-colors hover:bg-foreground/5 hover:text-foreground">
                <X className="h-4 w-4" />
              </button>
            </header>

            {cartError && <p role="alert" className="mx-5 mt-4 rounded-lg border border-red-500/20 p-3 text-xs text-red-400">{cartError}</p>}

            {items.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
                <span className="flex h-14 w-14 items-center justify-center rounded-full bg-foreground/[0.06] text-foreground/55"><ShoppingCart className="h-6 w-6" /></span>
                <p className="mt-4 text-sm font-semibold">Seu carrinho está vazio</p>
                <Link href="/marketplace" onClick={() => setIsCartOpen(false)} className="mt-5 inline-flex h-10 items-center gap-1.5 rounded-xl bg-foreground px-4 text-[13px] font-medium text-background">
                  Explorar Marketplace <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            ) : (
              <>
                <div className="custom-scrollbar flex-1 overflow-y-auto px-5">
                  <ul className="divide-y divide-surface-border">
                    <AnimatePresence initial={false}>
                      {items.map((item) => (
                        <motion.li
                          key={`${item.source}:${item.id}`}
                          layout
                          initial={{ opacity: 0, x: 16 }}
                          animate={{ opacity: 1, x: 0, transition: { duration: 0.25, ease: EASE } }}
                          exit={{ opacity: 0, x: 24, transition: { duration: 0.18 } }}
                          className="flex items-center gap-3 py-4"
                        >
                          <div className="h-16 w-20 shrink-0 overflow-hidden rounded-lg bg-foreground/[0.06]">
                            {item.cover_url ? (
                              <ProgressiveImage src={item.cover_url} alt="" className="h-full w-full object-cover" />
                            ) : (
                              <div className="flex h-full items-center justify-center text-xs font-semibold uppercase text-foreground/30">{item.name.substring(0, 2)}</div>
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-medium">{item.name}</p>
                            <p className="mt-1 text-sm font-semibold tabular-nums">{item.price === null ? <span className="font-normal text-foreground/60">Sob consulta</span> : brl(item.price)}</p>
                          </div>
                          <button onClick={() => void removeFromCart(item)} aria-label={`Remover ${item.name}`} title="Remover" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-foreground/45 transition-colors hover:bg-red-500/10 hover:text-red-400">
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </motion.li>
                      ))}
                    </AnimatePresence>
                  </ul>
                </div>

                <footer className="shrink-0 space-y-4 border-t border-surface-border p-5">
                  <div className="flex items-baseline justify-between">
                    <span className="text-sm text-foreground/70">Total</span>
                    <span className="text-xl font-semibold tabular-nums tracking-[-0.02em]">{hasUnpricedItems ? "A definir" : brl(total)}</span>
                  </div>
                  <motion.button whileTap={{ scale: 0.98 }} onClick={() => void handleCheckout()} className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-foreground text-sm font-semibold text-background transition-opacity hover:opacity-90">
                    <Lock className="h-4 w-4" /> Finalizar compra
                  </motion.button>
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
