"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronLeft, ChevronRight, Maximize2, X } from "lucide-react";
import { ProgressiveImage } from "@/components/ui/progressive-image";

/** Galeria do anúncio: imagem principal, miniaturas e visualização em tela cheia. */
export function ProductGallery({ images, name }: { images: string[]; name: string }) {
  const [index, setIndex] = useState(0);
  const [full, setFull] = useState(false);
  const thumbs = useRef<HTMLDivElement>(null);
  const count = images.length;
  const go = useCallback((d: number) => setIndex((i) => (i + d + count) % count), [count]);

  useEffect(() => {
    thumbs.current?.querySelector<HTMLElement>(`[data-i="${index}"]`)?.scrollIntoView({ block: "nearest", inline: "center", behavior: "smooth" });
  }, [index]);

  useEffect(() => {
    if (!full) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.stopPropagation(); setFull(false); }
      else if (e.key === "ArrowRight") go(1);
      else if (e.key === "ArrowLeft") go(-1);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [full, go]);

  if (!count) return null;
  const current = images[Math.min(index, count - 1)]!;
  const arrow = "absolute top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-background/85 text-foreground shadow-md backdrop-blur transition-opacity hover:bg-background";

  return (
    <div className="shrink-0 border-b border-surface-border">
      <div className="group relative aspect-[16/9] w-full overflow-hidden bg-foreground/[0.03]">
        <AnimatePresence initial={false} mode="popLayout">
          <motion.div key={current} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }} className="absolute inset-0">
            <ProgressiveImage src={current} alt={`${name}: imagem ${index + 1} de ${count}`} className="h-full w-full object-cover object-top" />
          </motion.div>
        </AnimatePresence>
        <button type="button" onClick={() => setFull(true)} aria-label="Ver em tela cheia" className="absolute inset-0 cursor-zoom-in" />
        {count > 1 && (
          <>
            <button type="button" onClick={() => go(-1)} aria-label="Imagem anterior" className={`${arrow} left-3 opacity-0 focus-visible:opacity-100 group-hover:opacity-100`}><ChevronLeft className="h-5 w-5" /></button>
            <button type="button" onClick={() => go(1)} aria-label="Próxima imagem" className={`${arrow} right-3 opacity-0 focus-visible:opacity-100 group-hover:opacity-100`}><ChevronRight className="h-5 w-5" /></button>
          </>
        )}
        <div className="pointer-events-none absolute bottom-3 right-3 flex items-center gap-2">
          {count > 1 && <span className="rounded-md bg-background/85 px-2 py-1 text-xs tabular-nums text-foreground backdrop-blur">{index + 1} / {count}</span>}
          <span className="flex items-center gap-1 rounded-md bg-background/85 px-2 py-1 text-xs text-foreground backdrop-blur"><Maximize2 className="h-3 w-3" /> Ampliar</span>
        </div>
      </div>

      {count > 1 && (
        <div ref={thumbs} className="custom-scrollbar flex gap-2 overflow-x-auto px-4 py-3 sm:px-6">
          {images.map((src, i) => (
            <button
              key={src + i}
              data-i={i}
              type="button"
              onClick={() => setIndex(i)}
              aria-label={`Ver imagem ${i + 1}`}
              aria-current={i === index}
              className={`relative aspect-[16/10] w-24 shrink-0 overflow-hidden rounded-lg border-2 transition-all ${i === index ? "border-accent" : "border-transparent opacity-60 hover:opacity-100"}`}
            >
              <ProgressiveImage src={src} alt="" className="h-full w-full object-cover object-top" />
            </button>
          ))}
        </div>
      )}

      {typeof document !== "undefined" && createPortal(
        <AnimatePresence>
          {full && (
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label={`Imagens de ${name}`}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-[1000] flex flex-col bg-black/95"
              onClick={(e) => { e.stopPropagation(); if (e.target === e.currentTarget) setFull(false); }}
            >
              <div className="flex h-14 shrink-0 items-center justify-between px-4 text-sm text-white/80">
                <span className="tabular-nums">{index + 1} de {count}</span>
                <button type="button" onClick={() => setFull(false)} aria-label="Fechar" className="flex h-9 w-9 items-center justify-center rounded-lg hover:bg-white/10"><X className="h-5 w-5" /></button>
              </div>
              {/* Prints de página inteira podem ser compridos: rolagem vertical. */}
              <div className="custom-scrollbar relative flex-1 overflow-y-auto px-4 pb-6" onClick={(e) => e.target === e.currentTarget && setFull(false)}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={current} alt={`${name}: imagem ${index + 1}`} className="mx-auto w-full max-w-5xl rounded-lg" />
              </div>
              {count > 1 && (
                <>
                  <button type="button" onClick={() => go(-1)} aria-label="Imagem anterior" className="fixed left-4 top-1/2 flex h-12 w-12 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"><ChevronLeft className="h-6 w-6" /></button>
                  <button type="button" onClick={() => go(1)} aria-label="Próxima imagem" className="fixed right-4 top-1/2 flex h-12 w-12 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"><ChevronRight className="h-6 w-6" /></button>
                </>
              )}
            </motion.div>
          )}
        </AnimatePresence>,
        document.body,
      )}
    </div>
  );
}
