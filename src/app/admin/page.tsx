"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { MotionConfig, motion } from "framer-motion";
import { ArrowUpRight, Code2, FolderKanban, Inbox, ShieldCheck, Users, Wallet } from "lucide-react";
import { AdminHero, type Activity } from "@/components/admin/AdminHero";
import { CountUp, SpotlightCard } from "@/components/dev-home/effects";
import { AreaChart, AreaChartLoading, BarChart, BarChartLoading, HBarChart, HBarChartLoading, RingChart, RingChartLoading, Sparkline, type Point } from "@/components/dev-home/charts";
import { PROJECT_STAGES, isProjectCancelled, projectStage } from "@/lib/project-stage";

type Project = { id: string; name: string; description: string | null; created_at: string; status: string | null; manual_progress: number | null; deploy_url: string | null; developer_id: string | null };
type Template = { id: string; name: string; price: number | string | null; status: string; views: number | null; created_at: string };
type Overview = {
  stats: { clients: number; activeProjects: number; pendingTasks: number; developers: number; pendingTemplates: number };
  projects: Project[];
  templates: Template[];
  signups: { created_at: string; role: string }[];
  requests: { id: string; status: string; created_at: string; project_name: string }[];
  recentClients: { id: string; name: string | null; email: string | null; avatar_url: string | null; created_at: string }[];
};

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: n % 1 ? 2 : 0 });
const dayKey = (d: Date) => d.toISOString().slice(0, 10);
const dayLabel = (d: Date) => d.toLocaleDateString("pt-BR", { day: "2-digit", month: "short" }).replace(".", "");
const templateIdOf = (desc: string | null) => /Origem: marketplace_template:([0-9a-f-]{36})\./i.exec(desc ?? "")?.[1]?.toLowerCase() ?? null;
// Paleta neutra: tons do texto do tema; só a etapa "No ar" usa a cor de destaque.
const STAGE_COLORS = [15, 28, 42, 58, 75].map((o) => `color-mix(in srgb, var(--foreground) ${o}%, transparent)`).concat("var(--accent)");
const OPEN_REQUEST = new Set(["submitted", "pending", "new", "open", "em_conversa", "orcamento_enviado"]);
const fade = (i: number) => ({ initial: { opacity: 0, y: 14 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.55, delay: 0.06 * i, ease: [0.16, 1, 0.3, 1] as const } });

export default function AdminOverview() {
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/admin/overview", { cache: "no-store" })
      .then(async (r) => { const j = await r.json(); if (!r.ok) throw new Error(j.error || "Não foi possível carregar o painel."); return j as Overview; })
      .then((j) => { if (active) setData(j); })
      .catch((e) => { if (active) setError(e instanceof Error ? e.message : "Não foi possível carregar o painel."); });
    return () => { active = false; };
  }, []);

  const loading = !data && !error;

  const m = useMemo(() => {
    // Compra estornada não entra em faturamento nem nas etapas.
    const projects = (data?.projects ?? []).filter((p) => !isProjectCancelled(p));
    const templates = data?.templates ?? [];
    const priceById = new Map(templates.map((t) => [t.id.toLowerCase(), Number(t.price) || 0]));
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const days = (n: number) => Array.from({ length: n }, (_, i) => { const d = new Date(today); d.setDate(d.getDate() - (n - 1 - i)); return d; });

    const revByDay = new Map<string, number>();
    const salesByTemplate = new Map<string, number>();
    let revenue = 0;
    for (const p of projects) {
      const id = templateIdOf(p.description);
      const price = id ? priceById.get(id) : undefined;
      if (!id || price === undefined) continue;
      revenue += price;
      salesByTemplate.set(id, (salesByTemplate.get(id) ?? 0) + 1);
      const k = dayKey(new Date(p.created_at));
      revByDay.set(k, (revByDay.get(k) ?? 0) + price);
    }
    let acc = 0;
    const revenueSeries: Point[] = days(30).map((d) => { acc += revByDay.get(dayKey(d)) ?? 0; return { label: dayLabel(d), value: acc }; });

    const signupsByDay = new Map<string, number>();
    for (const s of data?.signups ?? []) if (s.role === "client") { const k = dayKey(new Date(s.created_at)); signupsByDay.set(k, (signupsByDay.get(k) ?? 0) + 1); }
    const signupSeries: Point[] = days(14).map((d) => ({ label: dayLabel(d), value: signupsByDay.get(dayKey(d)) ?? 0 }));
    const signups30 = days(30).reduce((a, d) => a + (signupsByDay.get(dayKey(d)) ?? 0), 0);

    const stageCounts = PROJECT_STAGES.map(() => 0);
    for (const p of projects) stageCounts[projectStage(p)]! += 1;
    const stageSegments = PROJECT_STAGES.map((st, i) => ({ label: st.label, value: stageCounts[i]!, color: STAGE_COLORS[i]! }));

    const topTemplates: Point[] = [...templates]
      .map((t) => ({ label: t.name, value: salesByTemplate.get(t.id.toLowerCase()) ?? 0 }))
      .filter((t) => t.value > 0).sort((a, b) => b.value - a.value).slice(0, 5);
    const live = stageCounts[stageCounts.length - 1] ?? 0;
    const withoutDev = projects.filter((p) => !p.developer_id && !p.deploy_url).length;
    const openRequests = (data?.requests ?? []).filter((r) => OPEN_REQUEST.has(String(r.status).toLowerCase())).length;
    const projByDay = new Map<string, number>();
    for (const p of projects) { const k = dayKey(new Date(p.created_at)); projByDay.set(k, (projByDay.get(k) ?? 0) + 1); }
    const projectSpark = days(14).map((d) => projByDay.get(dayKey(d)) ?? 0);
    let accP = 0; const revenueSpark = days(14).map((d) => (accP += revByDay.get(dayKey(d)) ?? 0));
    const todayKey = dayKey(today);
    return { projectSpark, revenueSpark, revenueToday: revByDay.get(todayKey) ?? 0, revenue, sales: [...salesByTemplate.values()].reduce((a, b) => a + b, 0), revenueSeries, signupSeries, signups30, stageSegments, topTemplates, live, withoutDev, openRequests, last30: revenueSeries.at(-1)?.value ?? 0 };
  }, [data]);

  const stats = data?.stats;
  const attention = [
    { label: "Sites esperando moderação", value: stats?.pendingTemplates ?? 0, href: "/admin/marketplace", icon: ShieldCheck },
    { label: "Pedidos sob medida em aberto", value: m.openRequests, href: "/admin/requests", icon: Inbox },
    { label: "Projetos sem desenvolvedor", value: m.withoutDev, href: "/admin/add-site", icon: Code2 },
    { label: "Tarefas não concluídas", value: stats?.pendingTasks ?? 0, href: "/admin/tasks", icon: FolderKanban },
  ];
  const activity: Activity[] = useMemo(() => [
    ...(data?.recentClients ?? []).map((c) => ({ id: `c${c.id}`, when: c.created_at, kind: "client" as const, text: `${c.name || c.email || "Alguém"} criou uma conta` })),
    ...(data?.projects ?? []).slice(0, 8).map((p) => ({ id: `p${p.id}`, when: p.created_at, kind: "project" as const, text: `Novo projeto: ${p.name}` })),
    ...(data?.requests ?? []).map((r) => ({ id: `r${r.id}`, when: r.created_at, kind: "request" as const, text: `Pedido sob medida: ${r.project_name}` })),
    ...(data?.templates ?? []).map((t) => ({ id: `t${t.id}`, when: t.created_at, kind: "template" as const, text: `Site enviado ao Marketplace: ${t.name}` })),
  ].filter((a) => a.when).sort((a, b) => new Date(b.when).getTime() - new Date(a.when).getTime()), [data]);

  const kpis = [
    { label: "Faturamento", spark: m.revenueSpark, value: m.revenue, format: brl, icon: Wallet, hint: `${m.sales} ${m.sales === 1 ? "venda" : "vendas"} pelo Marketplace` },
    { label: "Clientes", spark: m.signupSeries.map((p) => p.value), value: stats?.clients ?? 0, icon: Users, hint: `+${m.signups30} nos últimos 30 dias` },
    { label: "Projetos", spark: m.projectSpark, value: stats?.activeProjects ?? 0, icon: FolderKanban, hint: `${m.live} no ar` },
    { label: "Desenvolvedores", spark: undefined as number[] | undefined, value: stats?.developers ?? 0, icon: Code2, hint: `${data?.templates.filter((t) => t.status === "approved").length ?? 0} sites à venda` },
  ];

  return (
    <MotionConfig>
      <div className="custom-scrollbar relative flex-1 overflow-y-auto bg-background text-foreground">
        <AdminHero
          loading={loading}
          triage={attention}
          revenueToday={m.revenueToday > 0 ? brl(m.revenueToday) : ""}
          rings={[
            { label: "Clientes", value: stats?.clients ?? 0, color: "color-mix(in srgb, #7dd3fc 55%, #71717a)" },
            { label: "Desenvolvedores", value: stats?.developers ?? 0, color: "color-mix(in srgb, #86efac 50%, #71717a)" },
            { label: "Projetos", value: stats?.activeProjects ?? 0, color: "color-mix(in srgb, var(--accent) 70%, #71717a)" },
          ]}
          activity={activity}
        />

        <div className="mx-auto w-full max-w-7xl space-y-6 px-4 pb-24 pt-8 sm:px-8">
          {error && <p role="alert" className="rounded-xl border border-red-500/25 bg-red-500/5 p-4 text-sm text-red-600 dark:text-red-400">{error}</p>}

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
            {kpis.map((k, i) => (
              <motion.div key={k.label} {...fade(i + 3)}>
                <SpotlightCard className={`group h-full overflow-hidden p-0 ${i === 0 ? "ring-1 ring-accent/25" : ""}`}>
                  {i === 0 && <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-accent/70 to-transparent" />}
                  <div className="relative p-5 pb-3">
                    <div className="flex items-center gap-2 text-[13px] text-foreground/60">
                      <k.icon className="h-3.5 w-3.5" /> {k.label}
                    </div>
                    <p className={`mt-3 font-semibold tracking-[-0.03em] tabular-nums ${i === 0 ? "text-3xl sm:text-4xl" : "text-2xl sm:text-3xl"}`}>
                      {loading ? <span className="inline-block h-8 w-24 animate-pulse rounded-md bg-foreground/[0.08]" /> : <CountUp value={k.value} format={k.format} />}
                    </p>
                    <p className="mt-1 text-xs text-foreground/55">{loading ? " " : k.hint}</p>
                  </div>
                  <div className="px-1 pb-1">
                    {!loading && k.spark && k.spark.some((v) => v > 0) ? <Sparkline data={k.spark} accent={i === 0} /> : <div className="mx-4 mb-4 h-px bg-surface-border" />}
                  </div>
                </SpotlightCard>
              </motion.div>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <motion.div {...fade(7)} className="lg:col-span-3">
              <SpotlightCard className="h-full p-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-medium">Faturamento acumulado</h2>
                    <p className="mt-0.5 text-xs text-foreground/55">Últimos 30 dias, pelo preço dos sites vendidos no Marketplace</p>
                  </div>
                  <p className="text-2xl font-semibold tracking-tight">{loading ? "—" : <CountUp value={m.last30} format={brl} />}</p>
                </div>
                <div className="mt-6">{loading ? <AreaChartLoading label="Carregando faturamento" /> : <AreaChart data={m.revenueSeries} format={brl} emptyLabel="Nenhuma venda nos últimos 30 dias." />}</div>
              </SpotlightCard>
            </motion.div>

          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <motion.div {...fade(9)}>
              <SpotlightCard className="h-full p-6">
                <h2 className="text-sm font-medium">Projetos por etapa</h2>
                <p className="mt-0.5 text-xs text-foreground/55">A mesma etapa que dev e cliente veem</p>
                <div className="mt-6">
                  {loading ? <RingChartLoading /> : <RingChart segments={m.stageSegments} center={<><span className="text-3xl font-semibold tabular-nums"><CountUp value={stats?.activeProjects ?? 0} /></span><span className="text-xs text-foreground/55">projetos</span></>} />}
                </div>
                {!loading && (
                  <ul className="mt-6 grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
                    {m.stageSegments.map((s) => (
                      <li key={s.label} className={`flex items-center gap-2 ${s.value ? "text-foreground/80" : "text-foreground/45"}`}>
                        <span className="h-2 w-2 rounded-full" style={{ backgroundColor: s.color }} />
                        <span className="truncate">{s.label}</span>
                        <span className="ml-auto tabular-nums">{s.value}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </SpotlightCard>
            </motion.div>

            <motion.div {...fade(10)}>
              <SpotlightCard className="h-full p-6">
                <div className="flex items-baseline justify-between">
                  <div>
                    <h2 className="text-sm font-medium">Novos clientes</h2>
                    <p className="mt-0.5 text-xs text-foreground/55">Cadastros por dia, últimas 2 semanas</p>
                  </div>
                  <span className="text-xs tabular-nums text-foreground/55">{m.signupSeries.reduce((a, d) => a + d.value, 0)} no período</span>
                </div>
                <div className="mt-6">{loading ? <BarChartLoading /> : <BarChart data={m.signupSeries} format={(n) => `${n} ${n === 1 ? "cadastro" : "cadastros"}`} />}</div>
              </SpotlightCard>
            </motion.div>

            <motion.div {...fade(11)}>
              <SpotlightCard className="h-full p-6">
                <h2 className="text-sm font-medium">Sites mais vendidos</h2>
                <p className="mt-0.5 text-xs text-foreground/55">Vendas no Marketplace desde o início</p>
                <div className="mt-6">
                  {loading ? <HBarChartLoading /> : m.topTemplates.length ? <HBarChart data={m.topTemplates} color="bg-foreground/70" format={(n) => `${n} ${n === 1 ? "venda" : "vendas"}`} /> : <p className="py-10 text-center text-sm text-foreground/55">As vendas aparecem aqui assim que acontecerem.</p>}
                </div>
              </SpotlightCard>
            </motion.div>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <motion.div {...fade(12)} className="lg:col-span-2">
              <SpotlightCard className="h-full p-6">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-medium">Projetos recentes</h2>
                  <Link href="/admin/deploy" className="inline-flex items-center gap-1 text-xs text-foreground/60 hover:text-foreground">Ver todos <ArrowUpRight className="h-3 w-3" /></Link>
                </div>
                {loading ? <div className="mt-5 space-y-3">{[0, 1, 2].map((i) => <div key={i} className="h-12 animate-pulse rounded-xl bg-foreground/[0.05]" />)}</div> : (data?.projects.length ?? 0) === 0 ? (
                  <p className="py-10 text-center text-sm text-foreground/55">Nenhum projeto ainda.</p>
                ) : (
                  <ul className="mt-4 divide-y divide-surface-border">
                    {data!.projects.slice(0, 6).map((p) => {
                      const st = projectStage(p);
                      const cancelled = isProjectCancelled(p);
                      return (
                        <li key={p.id} className="flex items-center gap-3 py-3">
                          <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: cancelled ? "#ef4444" : STAGE_COLORS[st] }} />
                          <p className="min-w-0 flex-1 truncate text-sm">{p.name}</p>
                          {!cancelled && !p.developer_id && !p.deploy_url && <span className="rounded-full bg-amber-500/10 px-2 py-0.5 text-[11px] text-amber-600 dark:text-amber-400">Sem dev</span>}
                          <span className="rounded-full bg-foreground/[0.06] px-2 py-0.5 text-[11px] text-foreground/75">{cancelled ? "Cancelado" : PROJECT_STAGES[st]!.label}</span>
                          <span className="hidden w-20 text-right text-xs text-foreground/50 sm:block">{new Date(p.created_at).toLocaleDateString("pt-BR", { day: "numeric", month: "short" }).replace(".", "")}</span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </SpotlightCard>
            </motion.div>

            <motion.div {...fade(13)}>
              <SpotlightCard className="h-full p-6">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-medium">Clientes novos</h2>
                  <Link href="/admin/clients" className="inline-flex items-center gap-1 text-xs text-foreground/60 hover:text-foreground">Ver todos <ArrowUpRight className="h-3 w-3" /></Link>
                </div>
                {loading ? <div className="mt-5 space-y-3">{[0, 1, 2, 3].map((i) => <div key={i} className="h-10 animate-pulse rounded-xl bg-foreground/[0.05]" />)}</div> : (
                  <ul className="mt-4 space-y-3">
                    {(data?.recentClients ?? []).map((c) => (
                      <li key={c.id} className="flex items-center gap-3">
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full bg-foreground/[0.07] text-xs font-medium">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          {c.avatar_url ? <img src={c.avatar_url} alt="" className="h-full w-full object-cover" /> : (c.name || c.email || "?").charAt(0).toUpperCase()}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm">{c.name || "Sem nome"}</p>
                          <p className="truncate text-xs text-foreground/50">{c.email}</p>
                        </div>
                        <span className="text-xs text-foreground/50">{new Date(c.created_at).toLocaleDateString("pt-BR", { day: "numeric", month: "short" }).replace(".", "")}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </SpotlightCard>
            </motion.div>
          </div>
        </div>
      </div>
    </MotionConfig>
  );
}
