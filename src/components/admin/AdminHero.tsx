"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowRight, CircleCheck, type LucideIcon } from "lucide-react";
import { CountUp } from "@/components/dev-home/effects";
import { useMotionPreferences } from "@/components/motion-preferences";

export type Triage = { label: string; value: number; href: string; icon: LucideIcon };
export type Activity = { id: string; when: string; text: string; kind: "client" | "project" | "request" | "template" };
type Ring = { label: string; value: number; color: string };

const KIND_COLOR: Record<Activity["kind"], string> = { client: "color-mix(in srgb, #7dd3fc 55%, #71717a)", project: "var(--accent)", request: "color-mix(in srgb, var(--foreground) 80%, transparent)", template: "color-mix(in srgb, var(--foreground) 65%, transparent)" };

function ago(v: string) {
  const min = Math.max(0, Math.round((Date.now() - new Date(v).getTime()) / 60000));
  if (min < 60) return `${min || 1} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h} h`;
  return `${Math.round(h / 24)} d`;
}

/**
 * Mapa vivo da plataforma: cada anel é um grupo real (um ponto por conta/projeto, até 40).
 * Cometas percorrem os anéis e "pacotes" saem do núcleo até pontos aleatórios.
 */
/** Círculo levemente ondulado; alternar entre fases dá o efeito "mole". */
function wobble(cx: number, cy: number, r: number, amp: number, phase: number) {
  const pts = 48;
  let d = "";
  for (let i = 0; i <= pts; i++) {
    const a = (i / pts) * Math.PI * 2;
    const rr = r + Math.sin(a * 3 + phase) * amp + Math.cos(a * 2 - phase) * amp * 0.6;
    d += `${i ? "L" : "M"}${(cx + Math.cos(a) * rr).toFixed(2)},${(cy + Math.sin(a) * rr).toFixed(2)}`;
  }
  return d + "Z";
}

const EASE = "0.45 0 0.55 1"; // ease-in-out suave para os "swooshes"

function Orbit({ rings, loading, hover, setHover }: { rings: Ring[]; loading: boolean; hover: number | null; setHover: (i: number | null) => void }) {
  const { lite } = useMotionPreferences();
  const reduce = useReducedMotion() || lite;
  const C = 150;
  const radii = [128, 92, 56];
  const speeds = [90, 70, 50];
  const [beams, setBeams] = useState<{ id: number; ring: number; angle: number }[]>([]);

  useEffect(() => {
    if (reduce || loading) return;
    let id = 0;
    const t = setInterval(() => {
      const ring = Math.floor(Math.random() * rings.length);
      setBeams((b) => [...b.slice(-5), { id: ++id, ring, angle: Math.random() * Math.PI * 2 }]);
    }, 900);
    return () => clearInterval(t);
  }, [reduce, loading, rings.length]);

  return (
    <svg viewBox="0 0 300 300" className="h-full w-full overflow-visible" role="img" aria-label={rings.map((r) => `${r.value} ${r.label}`).join(", ")}>
      <defs>
        <radialGradient id="orb-core"><stop offset="0%" stopColor="var(--accent)" stopOpacity="0.14" /><stop offset="100%" stopColor="var(--accent)" stopOpacity="0" /></radialGradient>
        {rings.map((r, i) => (
          <linearGradient key={i} id={`comet-${i}`} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor={r.color} stopOpacity="0" /><stop offset="100%" stopColor={r.color} stopOpacity="1" />
          </linearGradient>
        ))}
      </defs>

      <circle cx={C} cy={C} r="86" fill="url(#orb-core)">
        {!reduce && <animate attributeName="r" values="70;84;70" dur="6s" calcMode="spline" keySplines={`${EASE};${EASE}`} repeatCount="indefinite" />}
      </circle>

      {rings.map((ring, ri) => {
        const r = radii[ri]!;
        const n = loading ? 0 : Math.min(ring.value, 40);
        const active = hover === null || hover === ri;
        const circ = 2 * Math.PI * r;
        return (
          <g key={ring.label} opacity={active ? 1 : 0.25} style={{ transition: "opacity .3s" }} onPointerEnter={() => setHover(ri)} onPointerLeave={() => setHover(null)}>
            <circle cx={C} cy={C} r={r} fill="none" stroke="transparent" strokeWidth="18" />
            <path d={wobble(C, C, r, 2.2, ri)} fill="none" stroke="var(--foreground)" strokeOpacity={0.1}>
              {!reduce && <animate attributeName="d" dur={`${7 + ri * 2}s`} repeatCount="indefinite" calcMode="spline" keySplines={`${EASE};${EASE}`} values={`${wobble(C, C, r, 2.2, ri)};${wobble(C, C, r, 2.2, ri + 2.4)};${wobble(C, C, r, 2.2, ri)}`} />}
            </path>
            {/* cometa: arco com cauda em degradê girando no anel */}
            <g>
              {!reduce && <animateTransform attributeName="transform" type="rotate" values={`${ri * 120} ${C} ${C};${ri * 120 + (ri % 2 ? -360 : 360)} ${C} ${C}`} dur={`${4.5 + ri * 1.2}s`} calcMode="spline" keySplines="0.65 0 0.35 1" repeatCount="indefinite" />}
              <circle cx={C} cy={C} r={r} fill="none" stroke={`url(#comet-${ri})`} strokeWidth="2.5" strokeLinecap="round" strokeDasharray={`${circ * 0.04} ${circ}`} transform={`rotate(-90 ${C} ${C})`} opacity={0.85}>
                {!reduce && <animate attributeName="stroke-dasharray" dur={`${4.5 + ri * 1.2}s`} repeatCount="indefinite" calcMode="spline" keySplines={`${EASE};${EASE}`} values={`${circ * 0.03} ${circ};${circ * 0.3} ${circ};${circ * 0.03} ${circ}`} />}
              </circle>
            </g>
            <g>
              {!reduce && <animateTransform attributeName="transform" type="rotate" from={`0 ${C} ${C}`} to={`${ri % 2 ? -360 : 360} ${C} ${C}`} dur={`${speeds[ri]}s`} repeatCount="indefinite" />}
              {Array.from({ length: n }, (_, i) => {
                const a = (i / Math.max(n, 1)) * Math.PI * 2 + ri * 0.7;
                return (
                  <motion.circle key={i} cx={C + Math.cos(a) * r} cy={C + Math.sin(a) * r} r={hover === ri ? 3.4 : 2.4} fill={ring.color}
                    style={{ transition: "r .35s cubic-bezier(.34,1.56,.64,1)" }}
                    initial={{ opacity: 0, scale: 0 }} animate={{ opacity: 0.85, scale: 1 }}
                    transition={{ type: "spring", stiffness: 260, damping: 14, delay: 0.2 + i * 0.012 + ri * 0.12 }} />
                );
              })}
            </g>
          </g>
        );
      })}

      {/* pacotes de dados saindo do núcleo */}
      <AnimatePresence>
        {beams.map((b) => {
          const r = radii[b.ring]!;
          const x = C + Math.cos(b.angle) * r, y = C + Math.sin(b.angle) * r;
          const color = rings[b.ring]!.color;
          return (
            <g key={b.id}>
              <motion.line x1={C} y1={C} x2={x} y2={y} stroke={color} strokeWidth="1" strokeLinecap="round" initial={{ pathLength: 0, opacity: 0.35 }} animate={{ pathLength: 1, opacity: 0 }} exit={{ opacity: 0 }} transition={{ duration: 1.2, ease: [0.65, 0, 0.35, 1] }} />
              <motion.circle r="2.6" fill={color} initial={{ cx: C, cy: C, opacity: 1, r: 1.5 }} animate={{ cx: x, cy: y, opacity: [1, 1, 0], r: [1.5, 3.2, 2] }} transition={{ type: "spring", stiffness: 70, damping: 11, opacity: { type: "tween", duration: 1.3 }, r: { type: "tween", duration: 1.1, ease: [0.34, 1.56, 0.64, 1] } }} />
              <motion.circle cx={x} cy={y} fill="none" stroke={color} strokeWidth="1" initial={{ r: 2, opacity: 0.5 }} animate={{ r: 10, opacity: 0 }} transition={{ delay: 0.7, duration: 0.8, ease: [0.22, 1, 0.36, 1] }} />
            </g>
          );
        })}
      </AnimatePresence>

      <circle cx={C} cy={C} r="22" fill="var(--background)" stroke="var(--foreground)" strokeOpacity={0.15} />
      {!reduce && (
        <circle cx={C} cy={C} r="22" fill="none" stroke="var(--accent)" strokeWidth="1">
          <animate attributeName="r" values="22;48" dur="3.6s" calcMode="spline" keySplines="0.22 1 0.36 1" repeatCount="indefinite" />
          <animate attributeName="opacity" values="0.35;0" dur="3.6s" calcMode="spline" keySplines="0.22 1 0.36 1" repeatCount="indefinite" />
        </circle>
      )}
      <path d={`M${C - 5} ${C - 7} l10 0 l-7 7 l7 7 l-10 0`} fill="none" stroke="var(--accent)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Feed que gira sozinho: um acontecimento novo entra a cada poucos segundos. */
function Ticker({ items }: { items: Activity[] }) {
  const { lite } = useMotionPreferences();
  const reduce = useReducedMotion() || lite;
  const [offset, setOffset] = useState(0);
  useEffect(() => {
    if (reduce || items.length <= 4) return;
    const t = setInterval(() => setOffset((o) => (o + 1) % items.length), 3200);
    return () => clearInterval(t);
  }, [reduce, items.length]);
  const visible = Array.from({ length: Math.min(4, items.length) }, (_, i) => items[(offset + i) % items.length]!);
  return (
    <ul className="relative space-y-1.5">
      <AnimatePresence initial={false} mode="popLayout">
        {visible.map((a) => (
          <motion.li key={a.id} layout initial={{ opacity: 0, y: -10, filter: "blur(4px)" }} animate={{ opacity: 1, y: 0, filter: "blur(0px)" }} exit={{ opacity: 0, y: 10, filter: "blur(4px)" }} transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }} className="flex items-center gap-2 text-[13px]">
            <span className="relative flex h-1.5 w-1.5 shrink-0"><span className="absolute inset-0 rounded-full motion-safe:animate-ping" style={{ backgroundColor: KIND_COLOR[a.kind], opacity: 0.5 }} /><span className="relative h-1.5 w-1.5 rounded-full" style={{ backgroundColor: KIND_COLOR[a.kind] }} /></span>
            <span className="min-w-0 flex-1 truncate text-foreground/80">{a.text}</span>
            <span className="shrink-0 text-xs tabular-nums text-foreground/45">{ago(a.when)}</span>
          </motion.li>
        ))}
      </AnimatePresence>
    </ul>
  );
}

export function AdminHero({ loading, triage, rings, activity, revenueToday }: { loading: boolean; triage: Triage[]; rings: Ring[]; activity: Activity[]; revenueToday: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const open = triage.filter((t) => t.value > 0);
  const total = open.reduce((a, t) => a + t.value, 0);
  const date = new Date().toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" });

  return (
    <section className="relative overflow-hidden border-b border-surface-border">
      {/* Grade técnica com uma varredura lenta: ar de central de operações, sem copiar o painel do dev. */}
      <div aria-hidden="true" className="absolute inset-0 [background-image:linear-gradient(to_right,color-mix(in_srgb,var(--foreground)_6%,transparent)_1px,transparent_1px),linear-gradient(to_bottom,color-mix(in_srgb,var(--foreground)_6%,transparent)_1px,transparent_1px)] [background-size:44px_44px] [mask-image:radial-gradient(ellipse_80%_70%_at_70%_40%,black,transparent)]" />
      <div aria-hidden="true" className="absolute inset-y-0 -left-1/3 w-1/3 bg-gradient-to-r from-transparent via-accent/[0.07] to-transparent motion-safe:animate-[admin-sweep_9s_linear_infinite]" />
      <div aria-hidden="true" className="absolute -right-40 -top-40 h-[28rem] w-[28rem] rounded-full bg-accent/10 blur-[140px]" />

      <div className="relative mx-auto grid w-full max-w-7xl gap-10 px-4 pb-10 pt-8 sm:px-8 lg:grid-cols-[1.25fr_1fr]">
        <div className="flex flex-col">
          <div className="flex items-center gap-3 text-xs text-foreground/60">
            <span className="capitalize">{date}</span>
          </div>

          <h1 className="mt-6 text-4xl font-semibold leading-[1.02] tracking-[-0.04em] sm:text-6xl">
            {loading ? "Carregando a operação" : total === 0 ? <>Tudo sob controle.</> : <><span className="tabular-nums text-accent"><CountUp value={total} /></span> {total === 1 ? "decisão" : "decisões"} esperando por você.</>}
          </h1>
          <p className="mt-3 max-w-xl text-sm leading-relaxed text-foreground/65">
            Você vê tudo o que acontece na Susanoo: vendas, clientes, desenvolvedores e cada projeto. {revenueToday && <>Hoje entraram <strong className="font-medium text-foreground">{revenueToday}</strong>.</>}
          </p>

          <ol className="mt-8 grid gap-2 sm:grid-cols-2">
            {triage.map((t, i) => (
              <motion.li key={t.label} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15 + i * 0.06 }}>
                <Link href={t.href} className={`group flex items-center gap-3 rounded-xl border px-3.5 py-3 backdrop-blur-sm transition-colors ${t.value ? "border-accent/30 bg-accent/[0.06] hover:border-accent/60" : "border-surface-border bg-surface/50 hover:border-foreground/25"}`}>
                  <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${t.value ? "bg-accent text-white" : "bg-foreground/[0.06] text-foreground/50"}`}>
                    {t.value ? <t.icon className="h-4 w-4" /> : <CircleCheck className="h-4 w-4" />}
                  </span>
                  <span className={`min-w-0 flex-1 text-[13px] leading-tight ${t.value ? "text-foreground" : "text-foreground/55"}`}>{t.label}</span>
                  <span className="text-lg font-semibold tabular-nums">{loading ? "·" : t.value}</span>
                  <ArrowRight className="h-3.5 w-3.5 text-foreground/40 transition-transform group-hover:translate-x-0.5" />
                </Link>
              </motion.li>
            ))}
          </ol>
        </div>

        <div className="relative overflow-hidden rounded-2xl border border-surface-border bg-surface/70 backdrop-blur-xl">
          <div className="flex items-center justify-between border-b border-surface-border px-4 py-3">
            <p className="text-sm font-medium">Mapa da plataforma</p>
            <span className="inline-flex items-center gap-1.5 text-xs text-foreground/55"><span className="h-1.5 w-1.5 rounded-full bg-accent motion-safe:animate-pulse" />ao vivo · passe o mouse nos anéis</span>
          </div>
          <div className="grid grid-cols-[1fr_auto] items-center gap-2 px-4 pt-2">
            <div className="aspect-square max-h-64 w-full"><Orbit rings={rings} loading={loading} hover={hover} setHover={setHover} /></div>
            <ul className="space-y-3 pr-1 text-xs">
              {rings.map((r, i) => (
                <li key={r.label} onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)}
                  className="cursor-default transition-opacity duration-300" style={{ opacity: hover === null || hover === i ? 1 : 0.25 }}>
                  <p className="flex items-center gap-1.5 text-foreground/60"><span className="h-2 w-2 rounded-full" style={{ backgroundColor: r.color }} />{r.label}</p>
                  <p className="mt-0.5 text-xl font-semibold tabular-nums">{loading ? "—" : <CountUp value={r.value} />}</p>
                </li>
              ))}
            </ul>
          </div>
          <div className="border-t border-surface-border px-4 py-3">
            <p className="mb-2 text-xs text-foreground/55">Últimos acontecimentos</p>
            {loading ? <div className="space-y-2">{[0, 1, 2].map((i) => <div key={i} className="h-4 animate-pulse rounded bg-foreground/[0.06]" />)}</div> : activity.length === 0 ? (
              <p className="text-xs text-foreground/50">Nada novo ainda.</p>
            ) : (
              <Ticker items={activity.slice(0, 12)} />
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
