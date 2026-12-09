"use client";

import { useEffect, useRef, useState, type ReactNode, type PointerEvent } from "react";
import { animate, motion, useInView, useMotionValue, useMotionTemplate } from "framer-motion";
import { useMotionPreferences } from "@/components/motion-preferences";

const defaultFormat = (n: number) => Math.round(n).toLocaleString("pt-BR");

/** Número que conta até o valor quando entra na tela (CountUp). */
export function CountUp({ value, format = defaultFormat, duration = 1.4 }: { value: number; format?: (n: number) => string; duration?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, margin: "-40px" });
  const { reduceMotion } = useMotionPreferences();
  // O formato fica numa ref: funções criadas a cada render não podem reiniciar a contagem.
  const formatRef = useRef(format);
  useEffect(() => { formatRef.current = format; });
  const shown = useRef(0);
  const [display, setDisplay] = useState(() => format(0));
  useEffect(() => {
    if (!inView) return;
    if (reduceMotion) { shown.current = value; queueMicrotask(() => setDisplay(formatRef.current(value))); return; }
    const controls = animate(shown.current, value, {
      duration,
      ease: [0.16, 1, 0.3, 1],
      onUpdate: v => { shown.current = v; setDisplay(formatRef.current(v)); },
    });
    return () => controls.stop();
  }, [inView, value, duration, reduceMotion]);
  return <span ref={ref} className="tabular-nums">{display}</span>;
}

/** Cartão com brilho que segue o cursor (Spotlight Card). */
export function SpotlightCard({ children, className = "", glow = "color-mix(in srgb, var(--accent) 16%, transparent)" }: { children: ReactNode; className?: string; glow?: string }) {
  const x = useMotionValue(-400);
  const y = useMotionValue(-400);
  const bg = useMotionTemplate`radial-gradient(420px circle at ${x}px ${y}px, ${glow}, transparent 70%)`;
  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    x.set(e.clientX - r.left);
    y.set(e.clientY - r.top);
  };
  return (
    <div onPointerMove={onMove} onPointerLeave={() => { x.set(-400); y.set(-400); }} className={`group relative overflow-hidden rounded-2xl border border-surface-border bg-surface ${className}`}>
      <motion.div aria-hidden="true" className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-300 group-hover:opacity-100" style={{ background: bg }} />
      <div className="relative h-full">{children}</div>
    </div>
  );
}

/** Feixe de luz que percorre a borda (Border Beam). */
export function BorderBeam({ duration = 7 }: { duration?: number }) {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 rounded-[inherit] [mask:linear-gradient(#000,#000)_content-box_exclude,linear-gradient(#000,#000)] p-px">
      <motion.div
        className="absolute aspect-square w-32 [offset-anchor:50%_50%] [offset-path:rect(0_auto_auto_0_round_16px)]"
        style={{ background: "linear-gradient(to left, var(--accent), color-mix(in srgb, var(--accent) 30%, #38bdf8), transparent)" }}
        animate={{ offsetDistance: ["0%", "100%"] }}
        transition={{ duration, repeat: Infinity, ease: "linear" }}
      />
    </div>
  );
}

/** Texto com reflexo passando (Shiny Text). */
export function ShinyText({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <span className={`relative inline-block bg-[linear-gradient(110deg,var(--foreground)_35%,color-mix(in_srgb,var(--accent)_70%,white)_50%,var(--foreground)_65%)] bg-[length:250%_100%] bg-clip-text text-transparent motion-safe:animate-[shiny_6s_linear_infinite] ${className}`}>
      {children}
    </span>
  );
}

/** Grade de pontos que some nas bordas, para dar profundidade. */
export function DotGrid({ className = "" }: { className?: string }) {
  return <div aria-hidden="true" className={`pointer-events-none absolute inset-0 [background-image:radial-gradient(color-mix(in_srgb,var(--foreground)_14%,transparent)_1px,transparent_1px)] [background-size:22px_22px] [mask-image:radial-gradient(ellipse_at_top,black_20%,transparent_70%)] ${className}`} />;
}
