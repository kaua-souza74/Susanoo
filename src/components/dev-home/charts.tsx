"use client";

import { useId, useMemo, useRef, useState, type PointerEvent } from "react";
import { AnimatePresence, motion } from "framer-motion";

export type Point = { label: string; value: number };

/* ---------- utilidades ---------- */

/** Curva suave que passa por todos os pontos (Catmull-Rom convertido em Bézier). */
function smoothPath(pts: [number, number][]) {
  if (pts.length < 2) return "";
  let d = `M${pts[0]![0]},${pts[0]![1]}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i]!;
    const p1 = pts[i]!;
    const p2 = pts[i + 1]!;
    const p3 = pts[i + 2] ?? p2;
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C${c1[0]},${c1[1]} ${c2[0]},${c2[1]} ${p2[0]},${p2[1]}`;
  }
  return d;
}

const niceMax = (v: number) => {
  if (v <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
};

/* ---------- skeletons (um por gráfico) ---------- */

function ShimmerGrid({ rows = 4, vertical = false }: { rows?: number; vertical?: boolean }) {
  return (
    <div className={`absolute inset-0 flex ${vertical ? "flex-row" : "flex-col"} justify-between`} aria-hidden="true">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className={`${vertical ? "h-full w-px" : "h-px w-full"} overflow-hidden bg-foreground/[0.06]`}>
          {/* gridShimmerSync: todas as linhas brilham juntas */}
          <div className={`${vertical ? "h-1/2 w-full" : "h-full w-1/3"} bg-gradient-to-r from-transparent via-foreground/25 to-transparent motion-safe:animate-[chart-shimmer_1.8s_ease-in-out_infinite]`} />
        </div>
      ))}
    </div>
  );
}

export function AreaChartLoading({ label = "Carregando", height = 220 }: { label?: string; height?: number }) {
  const path = smoothPath([[0, 150], [80, 110], [160, 130], [240, 70], [320, 95], [400, 40], [480, 80], [560, 55], [640, 90]]);
  return (
    <div role="status" aria-label={label} className="relative w-full" style={{ height }}>
      <ShimmerGrid />
      <svg viewBox="0 0 640 200" preserveAspectRatio="none" className="absolute inset-0 h-full w-full">
        <motion.path d={path} fill="none" stroke="var(--foreground)" strokeOpacity={0.5} strokeWidth={2} vectorEffect="non-scaling-stroke"
          initial={{ pathLength: 0, opacity: 0.3 }} animate={{ pathLength: [0, 1, 1], opacity: [0.3, 0.6, 0] }} transition={{ duration: 2.2, repeat: Infinity, ease: "easeInOut" }} />
      </svg>
      <span className="absolute inset-0 flex items-center justify-center text-xs text-foreground/50">{label}…</span>
    </div>
  );
}

export function BarChartLoading({ bars = 14, height = 200 }: { bars?: number; height?: number }) {
  return (
    <div role="status" aria-label="Carregando" className="relative flex w-full items-end gap-1.5" style={{ height }}>
      <ShimmerGrid />
      {Array.from({ length: bars }, (_, i) => (
        <motion.div key={i} className="relative flex-1 rounded-t-md bg-foreground/[0.08]"
          animate={{ height: ["20%", `${30 + ((i * 37) % 55)}%`, "20%"] }}
          transition={{ duration: 1.6, repeat: Infinity, delay: i * 0.06, ease: "easeInOut" }} />
      ))}
    </div>
  );
}

export function HBarChartLoading({ rows = 4 }: { rows?: number }) {
  return (
    <div role="status" aria-label="Carregando" className="space-y-4">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i}>
          <div className="mb-2 h-3 w-1/3 rounded bg-foreground/[0.08]" />
          <div className="h-2.5 overflow-hidden rounded-full bg-foreground/[0.06]">
            <motion.div className="h-full rounded-full bg-foreground/[0.12]" animate={{ width: ["15%", `${40 + i * 12}%`, "15%"] }} transition={{ duration: 1.8, repeat: Infinity, delay: i * 0.12, ease: "easeInOut" }} />
          </div>
        </div>
      ))}
    </div>
  );
}

export function RingChartLoading({ size = 160 }: { size?: number }) {
  return (
    <div role="status" aria-label="Carregando" className="relative mx-auto" style={{ width: size, height: size }}>
      <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90">
        <circle cx="50" cy="50" r="40" fill="none" stroke="var(--foreground)" strokeOpacity={0.07} strokeWidth="10" />
        <motion.circle cx="50" cy="50" r="40" fill="none" stroke="var(--foreground)" strokeOpacity={0.25} strokeWidth="10" strokeLinecap="round"
          strokeDasharray="60 251" animate={{ strokeDashoffset: [0, -251] }} transition={{ duration: 1.6, repeat: Infinity, ease: "linear" }} />
      </svg>
    </div>
  );
}

/* ---------- Área (faturamento no tempo) ---------- */

export function AreaChart({ data, height = 220, format = (n: number) => String(n), emptyLabel }: { data: Point[]; height?: number; format?: (n: number) => string; emptyLabel?: string }) {
  const id = useId().replace(/:/g, "");
  const ref = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<number | null>(null);
  const W = 640, H = 200, PAD = 8;
  const max = niceMax(Math.max(...data.map(d => d.value), 0));
  const pts = useMemo<[number, number][]>(() => data.map((d, i) => [
    data.length === 1 ? W / 2 : (i / (data.length - 1)) * W,
    H - PAD - (d.value / max) * (H - PAD * 2),
  ]), [data, max]);
  const line = smoothPath(pts);
  const area = pts.length ? `${line} L${W},${H} L0,${H} Z` : "";
  const isEmpty = data.every(d => d.value === 0);

  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const i = Math.round(((e.clientX - r.left) / r.width) * (data.length - 1));
    setHover(Math.max(0, Math.min(data.length - 1, i)));
  };

  return (
    <div ref={ref} className="relative w-full select-none" style={{ height }} onPointerMove={onMove} onPointerLeave={() => setHover(null)}>
      <div className="absolute inset-0 flex flex-col justify-between" aria-hidden="true">
        {[0, 1, 2, 3].map(i => <div key={i} className="h-px w-full bg-foreground/[0.06]" />)}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible" role="img" aria-label="Gráfico de área">
        <defs>
          <linearGradient id={`fill-${id}`} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="var(--accent)" stopOpacity={0.45} />
            <stop offset="100%" stopColor="var(--accent)" stopOpacity={0} />
          </linearGradient>
          <filter id={`glow-${id}`} x="-20%" y="-50%" width="140%" height="200%">
            <feGaussianBlur stdDeviation="6" result="b" />
            <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
          </filter>
          {/* faixa de luz que corre pela linha */}
          <linearGradient id={`shine-${id}`} x1="0" x2="1" y1="0" y2="0" gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor="#fff" stopOpacity="0" />
            <stop offset="0.5" stopColor="#fff" stopOpacity="0.9" />
            <stop offset="1" stopColor="#fff" stopOpacity="0" />
            <animate attributeName="x1" values="-0.3;1" dur="3.2s" repeatCount="indefinite" />
            <animate attributeName="x2" values="0;1.3" dur="3.2s" repeatCount="indefinite" />
          </linearGradient>
          <mask id={`reveal-${id}`}>
            <motion.rect x="0" y="0" height={H} fill="#fff" initial={{ width: 0 }} animate={{ width: W }} transition={{ duration: 1.6, ease: [0.16, 1, 0.3, 1] }} />
          </mask>
          <linearGradient id={`stroke-${id}`} x1="0" x2="1" y1="0" y2="0">
            <stop offset="0%" stopColor="var(--accent)" stopOpacity={0.35} />
            <stop offset="100%" stopColor="var(--accent)" />
          </linearGradient>
        </defs>
        <path d={area} fill={`url(#fill-${id})`} mask={`url(#reveal-${id})`} />
        {!isEmpty && <path d={line} fill="none" stroke={`url(#stroke-${id})`} strokeWidth={6} strokeOpacity={0.35} vectorEffect="non-scaling-stroke" filter={`url(#glow-${id})`} mask={`url(#reveal-${id})`} />}
        <motion.path d={line} fill="none" stroke={`url(#stroke-${id})`} strokeWidth={2.5} strokeLinecap="round" vectorEffect="non-scaling-stroke"
          initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.6, ease: [0.16, 1, 0.3, 1] }} />
        {!isEmpty && <path d={line} fill="none" stroke={`url(#shine-${id})`} strokeWidth={2.5} strokeLinecap="round" vectorEffect="non-scaling-stroke" className="perf-heavy motion-reduce:hidden" />}
        {hover !== null && pts[hover] && (
          <line x1={pts[hover]![0]} x2={pts[hover]![0]} y1={0} y2={H} stroke="var(--foreground)" strokeOpacity={0.2} strokeDasharray="3 4" vectorEffect="non-scaling-stroke" />
        )}
      </svg>
      <AnimatePresence>
        {hover !== null && pts[hover] && data[hover] && (
          <motion.div
            key="dot"
            initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }}
            className="pointer-events-none absolute z-10"
            style={{ left: `${(pts[hover]![0] / W) * 100}%`, top: `${(pts[hover]![1] / H) * 100}%` }}
          >
            <span className="absolute -left-[6px] -top-[6px] h-3 w-3 rounded-full border-2 border-background bg-accent shadow-[0_0_0_6px_color-mix(in_srgb,var(--accent)_25%,transparent)]" />
            <div className={`absolute bottom-4 whitespace-nowrap rounded-lg border border-surface-border bg-surface px-3 py-2 text-xs shadow-xl ${hover > data.length * 0.7 ? "right-0" : "-translate-x-1/2"}`}>
              <p className="text-foreground/55">{data[hover]!.label}</p>
              <p className="mt-0.5 font-semibold text-foreground">{format(data[hover]!.value)}</p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      {!isEmpty && hover === null && pts.length > 0 && data.length > 0 && (
        <motion.div initial={{ opacity: 0, scale: 0.5 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 1.5 }} className="pointer-events-none absolute" style={{ left: `${(pts[pts.length - 1]![0] / W) * 100}%`, top: `${(pts[pts.length - 1]![1] / H) * 100}%` }}>
          <span className="absolute -left-3 -top-3 h-6 w-6 rounded-full bg-accent/40 motion-safe:animate-ping" />
          <span className="absolute -left-[5px] -top-[5px] h-2.5 w-2.5 rounded-full border-2 border-background bg-accent" />
          <span className="absolute bottom-3 right-1 whitespace-nowrap rounded-md bg-accent px-2 py-0.5 text-[11px] font-medium text-white shadow-lg">{format(data[data.length - 1]!.value)}</span>
        </motion.div>
      )}
      {isEmpty && emptyLabel && <p className="absolute inset-x-0 top-1/3 text-center text-sm text-foreground/50">{emptyLabel}</p>}
    </div>
  );
}

/* ---------- Barras verticais (vendas por dia) ---------- */

export function BarChart({ data, height = 200, format = (n: number) => String(n) }: { data: Point[]; height?: number; format?: (n: number) => string }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = niceMax(Math.max(...data.map(d => d.value), 0));
  return (
    <div className="relative w-full" style={{ height }}>
      <div className="absolute inset-0 bottom-6 flex flex-col justify-between" aria-hidden="true">
        {[0, 1, 2, 3].map(i => <div key={i} className="h-px w-full bg-foreground/[0.06]" />)}
      </div>
      <div className="absolute inset-0 bottom-6 flex items-end gap-1.5" role="img" aria-label="Gráfico de barras">
        {data.map((d, i) => {
          const pct = (d.value / max) * 100;
          const active = hover === i;
          return (
            <div key={d.label + i} className="relative flex h-full flex-1 items-end" onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)}>
              <motion.div
                className={`w-full rounded-t-md ${d.value > 0 ? "bg-gradient-to-t from-accent/70 to-accent" : "bg-foreground/[0.07]"} ${active ? "brightness-125" : ""}`}
                initial={{ height: 0 }}
                animate={{ height: d.value > 0 ? `${Math.max(pct, 4)}%` : "3%" }}
                transition={{ type: "spring", stiffness: 140, damping: 18, delay: i * 0.035 }}
              />
              <AnimatePresence>
                {active && (
                  <motion.div initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="pointer-events-none absolute -top-2 left-1/2 z-10 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-lg border border-surface-border bg-surface px-2.5 py-1.5 text-xs shadow-xl">
                    <span className="text-foreground/55">{d.label}</span> <span className="font-semibold">{format(d.value)}</span>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          );
        })}
      </div>
      <div className="absolute inset-x-0 bottom-0 flex justify-between text-[11px] text-foreground/45">
        <span>{data[0]?.label}</span><span>{data[Math.floor(data.length / 2)]?.label}</span><span>{data[data.length - 1]?.label}</span>
      </div>
    </div>
  );
}

/* ---------- Barras horizontais (ranking) ---------- */

export function HBarChart({ data, format = (n: number) => String(n), color = "bg-accent" }: { data: Point[]; format?: (n: number) => string; color?: string }) {
  const max = Math.max(...data.map(d => d.value), 1);
  return (
    <ul className="space-y-4">
      {data.map((d, i) => (
        <li key={d.label + i}>
          <div className="mb-1.5 flex items-baseline justify-between gap-3 text-[13px]">
            <span className="truncate text-foreground/80">{d.label}</span>
            <span className="shrink-0 font-medium tabular-nums">{format(d.value)}</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-foreground/[0.06]">
            <motion.div className={`h-full rounded-full ${color}`} initial={{ width: 0 }} whileInView={{ width: `${(d.value / max) * 100}%` }} viewport={{ once: true }} transition={{ duration: 1, ease: [0.16, 1, 0.3, 1], delay: i * 0.08 }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

/* ---------- Anel (distribuição) ---------- */

export function RingChart({ segments, size = 168, center }: { segments: { label: string; value: number; color: string }[]; size?: number; center?: React.ReactNode }) {
  const total = segments.reduce((a, s) => a + s.value, 0);
  const C = 2 * Math.PI * 40;
  let offset = 0;
  return (
    <div className="relative mx-auto" style={{ width: size, height: size }}>
      <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90" role="img" aria-label="Gráfico de anel">
        <circle cx="50" cy="50" r="40" fill="none" stroke="var(--foreground)" strokeOpacity={0.06} strokeWidth="10" />
        {total > 0 && segments.map((s, i) => {
          const len = (s.value / total) * C;
          const gap = segments.filter(x => x.value > 0).length > 1 ? 1.5 : 0;
          const el = (
            <motion.circle key={s.label} cx="50" cy="50" r="40" fill="none" stroke={s.color} strokeWidth="10" strokeLinecap="butt"
              strokeDasharray={`${Math.max(len - gap, 0)} ${C}`} strokeDashoffset={-offset}
              initial={{ strokeDasharray: `0 ${C}` }} whileInView={{ strokeDasharray: `${Math.max(len - gap, 0)} ${C}` }} viewport={{ once: true }}
              transition={{ duration: 1.1, ease: [0.16, 1, 0.3, 1], delay: 0.15 + i * 0.12 }} />
          );
          offset += len;
          return el;
        })}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">{center}</div>
    </div>
  );
}

/* ---------- Sparkline (mini tendência dentro dos cards) ---------- */

export function Sparkline({ data, accent = false, height = 44 }: { data: number[]; accent?: boolean; height?: number }) {
  const id = useId().replace(/:/g, "");
  if (data.length < 2) return null;
  const W = 200, H = 40;
  const max = Math.max(...data, 1);
  const pts = data.map((v, i) => [(i / (data.length - 1)) * W, H - 3 - (v / max) * (H - 8)] as [number, number]);
  const line = smoothPath(pts);
  const color = accent ? "var(--accent)" : "var(--foreground)";
  const last = pts[pts.length - 1]!;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="w-full overflow-visible" style={{ height }} aria-hidden="true">
      <defs>
        <linearGradient id={`spk-${id}`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity={accent ? 0.28 : 0.12} />
          <stop offset="100%" stopColor={color} stopOpacity={0} />
        </linearGradient>
      </defs>
      <motion.path d={`${line} L${W},${H} L0,${H} Z`} fill={`url(#spk-${id})`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.8, delay: 0.5 }} />
      <motion.path d={line} fill="none" stroke={color} strokeOpacity={accent ? 1 : 0.55} strokeWidth={1.75} strokeLinecap="round" vectorEffect="non-scaling-stroke"
        initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.3, ease: [0.65, 0, 0.35, 1] }} />
      <motion.circle cx={last[0]} cy={last[1]} r={2.6} fill={color} initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: "spring", stiffness: 300, damping: 15, delay: 1.2 }} />
    </svg>
  );
}
