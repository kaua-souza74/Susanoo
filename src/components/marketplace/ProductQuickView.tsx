"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowUpRight, Check, ChevronLeft, ChevronRight, ExternalLink, Loader2, ShoppingCart, X } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { ProgressiveImage } from "@/components/ui/progressive-image";
import { useCart } from "@/components/CartContext";
import { PUBLIC_TEMPLATE_FIELDS } from "@/lib/commerce/catalog-contract.mjs";

export type QuickViewTarget = { id: string; source: "marketplace_template" | "project" };

type Detail = {
  id: string;
  name: string;
  description: string | null;
  price: number | null;
  photos: string[];
  demoUrl: string | null;
  tags: string[];
  devId: string | null;
};

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export function ProductQuickView({ target, onClose }: { target: QuickViewTarget | null; onClose: () => void }) {
  const { items, addToCart, setIsCartOpen } = useCart();
  const [detail, setDetail] = useState<Detail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [photo, setPhoto] = useState(0);
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    if (!target) return;
    let active = true;
    setDetail(null); setError(null); setPhoto(0);
    (async () => {
      if (target.source === "marketplace_template") {
        const { data, error: err } = await supabase.from("marketplace_templates").select(PUBLIC_TEMPLATE_FIELDS).eq("id", target.id).maybeSingle();
        if (!active) return;
        if (err || !data) { setError("Este site não está mais disponível."); return; }
        const row = data as unknown as Record<string, unknown>;
        const price = Number(row.price);
        setDetail({
          id: String(row.id), name: String(row.name ?? ""), description: (row.description as string) ?? null,
          price: row.price === null || row.price === "" || !Number.isFinite(price) ? null : price,
          photos: Array.isArray(row.cover_images) ? (row.cover_images as unknown[]).filter((u): u is string => typeof u === "string") : [],
          demoUrl: (row.demo_url as string) ?? null,
          tags: Array.isArray(row.tags) ? (row.tags as unknown[]).filter((t): t is string => typeof t === "string") : [],
          devId: (row.dev_id as string) ?? null,
        });
      } else {
        const { data, error: err } = await supabase.from("projects").select("id,name,description,cover_url,deploy_url,domain_url").eq("id", target.id).maybeSingle();
        if (!active) return;
        if (err || !data) { setError("Este site não está mais disponível."); return; }
        setDetail({
          id: data.id, name: data.name, description: data.description, price: null,
          photos: data.cover_url ? [data.cover_url] : [], demoUrl: data.domain_url || data.deploy_url || null, tags: [], devId: null,
        });
      }
    })();
    return () => { active = false; };
  }, [target]);

  useEffect(() => {
    if (!target) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [target, onClose]);

  const inCart = Boolean(detail && target && items.some((i) => i.id === detail.id && i.source === target.source));
  const canBuy = target?.source === "marketplace_template" && detail?.price !== null && detail?.price !== undefined;

  const handleAdd = async () => {
    if (!detail || !target) return;
    if (inCart) { onClose(); setIsCartOpen(true); return; }
    setAdding(true);
    try { await addToCart({ id: detail.id, name: detail.name, price: detail.price, cover_url: detail.photos[0] ?? null, source: target.source }); }
    finally { setAdding(false); }
  };

  return (
    <AnimatePresence>
      {target ? (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-[1100] flex items-end justify-center bg-black/70 backdrop-blur-sm sm:items-center sm:p-5" role="dialog" aria-modal="true" aria-label={detail?.name || "Detalhes do site"}>
          <button type="button" aria-label="Fechar" onClick={onClose} className="absolute inset-0" />
          <motion.section initial={{ opacity: 0, y: 24, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 16, scale: 0.98 }} transition={{ type: "spring", damping: 30, stiffness: 320 }} className="relative z-10 flex max-h-[92svh] w-full max-w-3xl flex-col overflow-hidden rounded-t-3xl bg-surface shadow-2xl ring-1 ring-surface-border sm:rounded-3xl">
            <button type="button" onClick={onClose} aria-label="Fechar" className="absolute right-3 top-3 z-10 flex h-9 w-9 items-center justify-center rounded-full bg-black/50 text-white backdrop-blur-md hover:bg-black/70"><X className="h-4 w-4" /></button>
            {error ? (
              <p className="px-6 py-16 text-center text-sm text-foreground/60">{error}</p>
            ) : !detail ? (
              <div className="flex h-72 items-center justify-center"><Loader2 className="h-5 w-5 animate-spin text-foreground/50" /></div>
            ) : (
              <div className="custom-scrollbar overflow-y-auto">
                <div className="relative aspect-[16/9] bg-[#09090b]">
                  {detail.photos[photo] ? <ProgressiveImage src={detail.photos[photo]} alt={detail.name} className="h-full w-full object-contain" /> : null}
                  {detail.photos.length > 1 ? (
                    <>
                      <button type="button" aria-label="Foto anterior" onClick={() => setPhoto((p) => (p - 1 + detail.photos.length) % detail.photos.length)} className="absolute left-3 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-black/50 text-white hover:bg-black/70"><ChevronLeft className="h-4 w-4" /></button>
                      <button type="button" aria-label="Próxima foto" onClick={() => setPhoto((p) => (p + 1) % detail.photos.length)} className="absolute right-3 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-black/50 text-white hover:bg-black/70"><ChevronRight className="h-4 w-4" /></button>
                      <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 gap-1.5">{detail.photos.map((_, i) => <span key={i} className={`h-1.5 rounded-full transition-all ${i === photo ? "w-4 bg-white" : "w-1.5 bg-white/40"}`} />)}</div>
                    </>
                  ) : null}
                </div>
                <div className="p-5 sm:p-6">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <h2 className="text-xl font-semibold tracking-tight">{detail.name}</h2>
                    <p className="text-xl font-semibold tabular-nums">{detail.price !== null ? brl(detail.price) : <span className="text-base font-normal text-foreground/60">Sob consulta</span>}</p>
                  </div>
                  {detail.tags.length ? <div className="mt-3 flex flex-wrap gap-1.5">{detail.tags.map((t) => <span key={t} className="rounded-full bg-foreground/[0.06] px-2.5 py-0.5 text-[11px] text-foreground/60">{t}</span>)}</div> : null}
                  {detail.description ? <p className="mt-4 whitespace-pre-line text-sm leading-relaxed text-foreground/75">{detail.description}</p> : null}
                  <div className="mt-6 flex flex-wrap gap-2">
                    {canBuy ? (
                      <button type="button" onClick={handleAdd} disabled={adding} className="flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-foreground px-5 text-sm font-semibold text-background hover:opacity-90 disabled:opacity-60">
                        {adding ? <Loader2 className="h-4 w-4 animate-spin" /> : inCart ? <Check className="h-4 w-4" /> : <ShoppingCart className="h-4 w-4" />}
                        {inCart ? "Ver no carrinho" : "Adicionar ao carrinho"}
                      </button>
                    ) : null}
                    {detail.demoUrl ? (
                      <a href={detail.demoUrl} target="_blank" rel="noopener noreferrer" className="flex h-11 items-center justify-center gap-2 rounded-xl border border-surface-border px-5 text-sm font-medium hover:bg-foreground/5"><ExternalLink className="h-4 w-4" /> Ver demonstração</a>
                    ) : null}
                    {target.source === "marketplace_template" ? (
                      <Link href={`/marketplace?productId=${encodeURIComponent(detail.id)}`} className="flex h-11 items-center justify-center gap-1.5 rounded-xl px-4 text-sm font-medium text-foreground/60 hover:bg-foreground/5 hover:text-foreground">Abrir no marketplace <ArrowUpRight className="h-4 w-4" /></Link>
                    ) : null}
                    {target.source === "marketplace_template" ? (
                      <Link href={`/modelos/${encodeURIComponent(detail.id)}`} className="flex h-11 items-center justify-center gap-1.5 rounded-xl px-4 text-sm font-medium text-foreground/60 hover:bg-foreground/5 hover:text-foreground">Página do modelo <ArrowUpRight className="h-4 w-4" /></Link>
                    ) : null}
                  </div>
                </div>
              </div>
            )}
          </motion.section>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
