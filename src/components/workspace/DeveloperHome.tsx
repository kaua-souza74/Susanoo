"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { MotionConfig, motion } from "framer-motion";
import { AlertTriangle, ArrowRight, ArrowUpRight, Eye, Inbox, MessageSquareText, PenLine, Plus, ShoppingBag, Star, TrendingUp, Wallet } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { ProgressiveImage } from "@/components/ui/progressive-image";
import { DashboardHeaderActions } from "@/components/DashboardHeaderActions";
import { isProjectCancelled } from "@/lib/project-stage";
import { PROCESS_STAGES, stageIndexFor } from "@/components/workspace/ProjectAside";
import { Aurora } from "@/components/dev-home/Aurora";
import { BorderBeam, CountUp, DotGrid, ShinyText, SpotlightCard } from "@/components/dev-home/effects";
import { AreaChart, AreaChartLoading, BarChart, BarChartLoading, HBarChart, HBarChartLoading, RingChart, RingChartLoading, type Point } from "@/components/dev-home/charts";

type Template = { id: string; name: string; price: number | string | null; status: string; views: number | null; sales_count: number | null; cover_images: string[] | null; created_at: string };
type Project = { id: string; name: string; client_id: string; description: string | null; created_at: string; manual_progress: number | null; deploy_url: string | null; status: string | null };
type Review = { rating: number; created_at: string };

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: n % 1 ? 2 : 0 });
const brlShort = (n: number) => (n >= 1000 ? `R$ ${(n / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mil` : brl(n));
const dayKey = (d: Date) => d.toISOString().slice(0, 10);
const dayLabel = (d: Date) => d.toLocaleDateString("pt-BR", { day: "2-digit", month: "short" }).replace(".", "");
const templateIdOf = (desc: string | null) => /Origem: marketplace_template:([0-9a-f-]{36})\./i.exec(desc ?? "")?.[1]?.toLowerCase() ?? null;
const STAGE_COLORS = ["#a78bfa", "#38bdf8", "var(--accent)", "#f59e0b", "#10b981", "#22c55e"];

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite";
}

const fade = (i: number) => ({ initial: { opacity: 0, y: 14 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.55, delay: 0.08 * i, ease: [0.16, 1, 0.3, 1] as const } });

export default function DeveloperHome() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState("");
  const [templates, setTemplates] = useState<Template[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [openAdjustments, setOpenAdjustments] = useState(0);
  const [pendingRequests, setPendingRequests] = useState(0);
  const [removals, setRemovals] = useState<{ id: string; title: string; content: string }[]>([]);
  const dismissRemoval = (id: string) => {
    setRemovals((rs) => rs.filter((r) => r.id !== id));
    // O aviso fica até o dev clicar em "Entendi", mesmo que a notificação já tenha sido lida no sino.
    try {
      const seen = JSON.parse(localStorage.getItem("susanoo_seen_removals") || "[]") as string[];
      localStorage.setItem("susanoo_seen_removals", JSON.stringify([...seen, id].slice(-50)));
    } catch { /* sem storage */ }
  };

  useEffect(() => {
    let active = true;
    (async () => {
      const [{ data: { user } }, { data: { session } }] = await Promise.all([
        supabase.auth.getUser(),
        supabase.auth.getSession(),
      ]);
      if (!active) return;
      if (!user) { router.replace("/login"); return; }
      const [profileRes, removalRes, tplRes, projRes, revRes, reqRes] = await Promise.all([
        supabase.from("profiles").select("name").eq("id", user.id).maybeSingle(),
        supabase.from("notifications").select("id,title,content").eq("user_id", user.id).like("title", "Site removido do Marketplace:%").order("created_at", { ascending: false }),
        session?.access_token
          ? fetch("/api/developer/marketplace-templates", {
              headers: { Authorization: `Bearer ${session.access_token}` },
              cache: "no-store",
            }).then(async (response) => {
              if (!response.ok) throw new Error("Não foi possível carregar seus sites");
              return response.json() as Promise<{ templates?: Template[] }>;
            }).then(({ templates }) => ({ data: templates ?? [], error: null }))
              .catch((error: Error) => ({ data: null, error }))
          : Promise.resolve({ data: null, error: new Error("Sessão ausente") }),
        supabase.from("projects").select("id,name,client_id,description,created_at,manual_progress,deploy_url,status").eq("developer_id", user.id).order("created_at", { ascending: false }),
        supabase.from("reviews").select("rating,created_at").eq("developer_id", user.id),
        supabase.from("custom_site_requests").select("id", { count: "exact", head: true }).eq("preferred_developer_id", user.id).in("status", ["pending", "new", "open", "aberto"]),
      ]);
      if (!active) return;
      const raw = (profileRes.data?.name || user.user_metadata?.full_name || "").trim().split(/\s+/)[0] ?? "";
      setName(raw ? raw.charAt(0).toUpperCase() + raw.slice(1).toLowerCase() : "");
      // Compra estornada não conta como venda nem como trabalho em aberto.
      const projs = ((projRes.data ?? []) as Project[]).filter((p) => !isProjectCancelled(p));
      setTemplates((tplRes.data ?? []) as Template[]);
      setProjects(projs);
      setReviews((revRes.data ?? []) as Review[]);
      setPendingRequests(reqRes.count ?? 0);
      let seen: string[] = [];
      try { seen = JSON.parse(localStorage.getItem("susanoo_seen_removals") || "[]"); } catch { /* sem storage */ }
      setRemovals(((removalRes.data ?? []) as { id: string; title: string; content: string }[]).filter((r) => !seen.includes(r.id)).slice(0, 3));
      if (projs.length) {
        const { count } = await supabase.from("customization_markers").select("id", { count: "exact", head: true }).in("project_id", projs.map(p => p.id)).eq("status", "open");
        if (active) setOpenAdjustments(count ?? 0);
      }
      if (active) setLoading(false);
    })();
    return () => { active = false; };
  }, [router]);

  /* ---------- números reais derivados ---------- */
  const m = useMemo(() => {
    const priceById = new Map(templates.map(t => [t.id.toLowerCase(), Number(t.price) || 0]));
    const sales = projects.map(p => ({ project: p, templateId: templateIdOf(p.description) })).filter(s => s.templateId && priceById.has(s.templateId));
    const revenue = sales.reduce((a, s) => a + (priceById.get(s.templateId!) ?? 0), 0);

    const today = new Date(); today.setHours(0, 0, 0, 0);
    const days = (n: number) => Array.from({ length: n }, (_, i) => { const d = new Date(today); d.setDate(d.getDate() - (n - 1 - i)); return d; });
    const revByDay = new Map<string, number>();
    const salesByDay = new Map<string, number>();
    for (const s of sales) {
      const k = dayKey(new Date(s.project.created_at));
      revByDay.set(k, (revByDay.get(k) ?? 0) + (priceById.get(s.templateId!) ?? 0));
      salesByDay.set(k, (salesByDay.get(k) ?? 0) + 1);
    }
    // Faturamento acumulado nos últimos 30 dias: a curva sobe a cada venda.
    let acc = 0;
    const revenueSeries: Point[] = days(30).map(d => { acc += revByDay.get(dayKey(d)) ?? 0; return { label: dayLabel(d), value: acc }; });
    const salesSeries: Point[] = days(14).map(d => ({ label: dayLabel(d), value: salesByDay.get(dayKey(d)) ?? 0 }));
    const last30 = revenueSeries[revenueSeries.length - 1]?.value ?? 0;

    const views = templates.reduce((a, t) => a + (Number(t.views) || 0), 0);
    const viewsRanking: Point[] = [...templates].sort((a, b) => (Number(b.views) || 0) - (Number(a.views) || 0)).slice(0, 5).map(t => ({ label: t.name, value: Number(t.views) || 0 }));
    const salesPerTemplate = new Map<string, number>();
    for (const s of sales) salesPerTemplate.set(s.templateId!, (salesPerTemplate.get(s.templateId!) ?? 0) + 1);

    const stageCounts = Array.from({ length: PROCESS_STAGES.length + 1 }, () => 0);
    for (const p of projects) stageCounts[stageIndexFor(p, false, 0)]! += 1;
    const stageSegments = [...PROCESS_STAGES.map(s => s.label), "No ar"].map((label, i) => ({ label, value: stageCounts[i]!, color: STAGE_COLORS[i]! }));

    const rating = reviews.length ? reviews.reduce((a, r) => a + Number(r.rating || 0), 0) / reviews.length : 0;
    const ratingDist: Point[] = [5, 4, 3, 2, 1].map(star => ({ label: `${star} estrela${star > 1 ? "s" : ""}`, value: reviews.filter(r => Math.round(Number(r.rating)) === star).length }));
    const conversion = views > 0 ? (sales.length / views) * 100 : 0;
    return { revenue, salesCount: sales.length, revenueSeries, salesSeries, last30, views, viewsRanking, salesPerTemplate, stageSegments, rating, ratingDist, conversion };
  }, [templates, projects, reviews]);

  const published = templates.filter(t => t.status === "published" || t.status === "approved").length;
  const inReview = templates.length - published;
  const summary = openAdjustments > 0
    ? `${openAdjustments} ${openAdjustments === 1 ? "ajuste está" : "ajustes estão"} esperando por você.`
    : pendingRequests > 0
      ? `${pendingRequests} ${pendingRequests === 1 ? "pedido sob medida chegou" : "pedidos sob medida chegaram"} para você.`
      : templates.length === 0
        ? "Publique seu primeiro site e comece a vender."
        : "Tudo em dia por aqui. Bom momento para publicar algo novo.";

  const kpis = [
    { label: "Faturamento", value: m.revenue, format: brl, icon: Wallet, hint: m.salesCount ? `${m.salesCount} ${m.salesCount === 1 ? "venda" : "vendas"} no total` : "Nenhuma venda ainda" },
    { label: "Vendas", value: m.salesCount, icon: ShoppingBag, hint: `${projects.length} ${projects.length === 1 ? "projeto" : "projetos"} com você` },
    { label: "Visualizações", value: m.views, icon: Eye, hint: m.views ? `${m.conversion.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}% viram compra` : "Nos seus anúncios" },
    { label: "Nota média", value: m.rating, format: (n: number) => n.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 }), icon: Star, hint: reviews.length ? `${reviews.length} ${reviews.length === 1 ? "avaliação" : "avaliações"}` : "Sem avaliações ainda" },
  ];

  return (
    <MotionConfig>
      <div className="custom-scrollbar relative flex-1 overflow-y-auto bg-background text-foreground">
        {/* ---------- Hero ---------- */}
        <section className="relative overflow-hidden border-b border-surface-border">
          <Aurora className="opacity-90" />
          <DotGrid />
          <div className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-b from-transparent to-background" aria-hidden="true" />
          <div className="relative mx-auto w-full max-w-7xl px-4 pb-14 pt-6 sm:px-8">
            <div className="flex items-center justify-end"><DashboardHeaderActions /></div>
            <motion.p {...fade(0)} className="mt-8 text-sm text-foreground/60">{greeting()}{name ? `, ${name}` : ""}</motion.p>
            <motion.h1 {...fade(1)} className="mt-2 max-w-3xl text-4xl font-semibold leading-[1.05] tracking-[-0.035em] sm:text-6xl">
              <ShinyText>{loading ? "Carregando seu painel" : summary}</ShinyText>
            </motion.h1>
            <motion.div {...fade(2)} className="mt-8 flex flex-wrap gap-3">
              <Link href="/dashboard/add-site" className="group relative inline-flex h-11 items-center gap-2 overflow-hidden rounded-xl bg-accent px-5 text-sm font-medium text-white shadow-[0_12px_40px_-12px_var(--accent)] transition-transform hover:-translate-y-0.5">
                <Plus className="h-4 w-4" /> Publicar site
                <span className="absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/25 to-transparent transition-transform duration-700 group-hover:translate-x-full" aria-hidden="true" />
              </Link>
              <Link href={openAdjustments ? "/orders?tab=adjustments" : "/orders"} className="inline-flex h-11 items-center gap-2 rounded-xl border border-surface-border bg-surface/70 px-5 text-sm font-medium backdrop-blur-md transition-colors hover:bg-surface">
                <Inbox className="h-4 w-4" /> Ver pedidos
                {(openAdjustments + pendingRequests) > 0 && <span className="rounded-full bg-accent px-1.5 text-[11px] text-white tabular-nums">{openAdjustments + pendingRequests}</span>}
              </Link>
              <Link href="/chat" className="inline-flex h-11 items-center gap-2 rounded-xl px-4 text-sm text-foreground/70 transition-colors hover:text-foreground">
                <MessageSquareText className="h-4 w-4" /> Mensagens
              </Link>
            </motion.div>
          </div>
        </section>

        <div className="relative mx-auto w-full max-w-7xl space-y-6 px-4 pb-24 pt-8 sm:px-8">
          {/* ---------- Avisos de moderação ---------- */}
          {removals.map((r) => (
            <div key={r.id} role="alert" className="flex items-start gap-3 rounded-2xl border border-red-500/30 bg-red-500/[0.05] p-4">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-red-500" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-foreground">{r.title.replace("Site removido do Marketplace:", "A equipe Susanoo removeu").trim()} do Marketplace</p>
                <p className="mt-1 whitespace-pre-line text-sm text-foreground/70"><span className="text-foreground/50">Motivo:</span> {r.content}</p>
                <p className="mt-2 text-xs text-foreground/50">Corrija o que foi apontado e envie o site de novo para análise. Dúvidas? Fale com a equipe pelo chat.</p>
              </div>
              <button type="button" onClick={() => dismissRemoval(r.id)} className="shrink-0 rounded-lg px-2.5 py-1.5 text-xs text-foreground/60 hover:bg-foreground/[0.06] hover:text-foreground">Entendi</button>
            </div>
          ))}

          {/* ---------- KPIs ---------- */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
            {kpis.map((k, i) => (
              <motion.div key={k.label} {...fade(i + 3)}>
                <SpotlightCard className="h-full p-5">
                  {i === 0 && m.revenue > 0 && <BorderBeam />}
                  <div className="flex items-center justify-between">
                    <span className="text-[13px] text-foreground/60">{k.label}</span>
                    <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-foreground/[0.05] text-foreground/70"><k.icon className="h-4 w-4" /></span>
                  </div>
                  <p className="mt-3 text-2xl font-semibold tracking-tight sm:text-3xl">
                    {loading ? <span className="inline-block h-8 w-24 animate-pulse rounded-md bg-foreground/[0.08]" /> : <CountUp value={k.value} format={k.format} />}
                  </p>
                  <p className="mt-1 text-xs text-foreground/50">{k.hint}</p>
                </SpotlightCard>
              </motion.div>
            ))}
          </div>

          {/* ---------- Faturamento + funil ---------- */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <motion.div {...fade(7)} className="lg:col-span-2">
              <SpotlightCard className="h-full p-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-medium">Faturamento acumulado</h2>
                    <p className="mt-0.5 text-xs text-foreground/55">Últimos 30 dias, somando o preço dos sites vendidos</p>
                  </div>
                  <div className="text-right">
                    <p className="text-2xl font-semibold tracking-tight">{loading ? "—" : <CountUp value={m.last30} format={brlShort} />}</p>
                    <p className="inline-flex items-center gap-1 text-xs text-emerald-500"><TrendingUp className="h-3 w-3" /> em 30 dias</p>
                  </div>
                </div>
                <div className="mt-6">
                  {loading ? <AreaChartLoading label="Carregando faturamento" /> : <AreaChart data={m.revenueSeries} format={brl} emptyLabel="Quando você vender, a curva começa a subir aqui." />}
                </div>
              </SpotlightCard>
            </motion.div>

            <motion.div {...fade(8)}>
              <SpotlightCard className="h-full p-6">
                <h2 className="text-sm font-medium">Projetos por etapa</h2>
                <p className="mt-0.5 text-xs text-foreground/55">Onde está cada projeto com você</p>
                <div className="mt-6">
                  {loading ? <RingChartLoading /> : (
                    <RingChart segments={m.stageSegments} center={<><span className="text-3xl font-semibold tabular-nums"><CountUp value={projects.length} /></span><span className="text-xs text-foreground/55">{projects.length === 1 ? "projeto" : "projetos"}</span></>} />
                  )}
                </div>
                {!loading && (
                  <ul className="mt-6 grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
                    {m.stageSegments.map(s => (
                      <li key={s.label} className={`flex items-center gap-2 ${s.value ? "text-foreground/80" : "text-foreground/40"}`}>
                        <span className="h-2 w-2 rounded-full" style={{ backgroundColor: s.color }} />
                        <span className="truncate">{s.label}</span>
                        <span className="ml-auto tabular-nums">{s.value}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </SpotlightCard>
            </motion.div>
          </div>

          {/* ---------- Vendas por dia + visualizações ---------- */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <motion.div {...fade(9)}>
              <SpotlightCard className="h-full p-6">
                <div className="flex items-baseline justify-between">
                  <div>
                    <h2 className="text-sm font-medium">Vendas por dia</h2>
                    <p className="mt-0.5 text-xs text-foreground/55">Últimas duas semanas</p>
                  </div>
                  <span className="text-xs text-foreground/55 tabular-nums">{m.salesSeries.reduce((a, d) => a + d.value, 0)} no período</span>
                </div>
                <div className="mt-6">{loading ? <BarChartLoading /> : <BarChart data={m.salesSeries} format={n => `${n} ${n === 1 ? "venda" : "vendas"}`} />}</div>
              </SpotlightCard>
            </motion.div>

            <motion.div {...fade(10)}>
              <SpotlightCard className="h-full p-6" glow="color-mix(in srgb, #38bdf8 14%, transparent)">
                <h2 className="text-sm font-medium">Sites mais vistos</h2>
                <p className="mt-0.5 text-xs text-foreground/55">Visualizações de cada anúncio no Marketplace</p>
                <div className="mt-6">
                  {loading ? <HBarChartLoading /> : m.viewsRanking.length ? (
                    <HBarChart data={m.viewsRanking} color="bg-gradient-to-r from-sky-400 to-accent" format={n => n.toLocaleString("pt-BR")} />
                  ) : <p className="py-10 text-center text-sm text-foreground/50">Publique um site para ver quantas pessoas abrem o anúncio.</p>}
                </div>
              </SpotlightCard>
            </motion.div>
          </div>

          {/* ---------- Sites + reputação ---------- */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <motion.div {...fade(11)} className="lg:col-span-2">
              <SpotlightCard className="h-full p-6">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-medium">Seus sites</h2>
                    <p className="mt-0.5 text-xs text-foreground/55">{published} no ar{inReview ? ` · ${inReview} em análise` : ""}</p>
                  </div>
                  <Link href="/marketplace" className="inline-flex items-center gap-1 text-xs text-foreground/60 transition-colors hover:text-foreground">Ver no Marketplace <ArrowUpRight className="h-3 w-3" /></Link>
                </div>
                {loading ? (
                  <div className="mt-5 space-y-3">{[0, 1, 2].map(i => <div key={i} className="h-16 animate-pulse rounded-xl bg-foreground/[0.05]" />)}</div>
                ) : templates.length === 0 ? (
                  <div className="mt-5 flex flex-col items-center rounded-xl border border-dashed border-surface-border px-6 py-12 text-center">
                    <p className="font-medium">Nenhum site publicado ainda</p>
                    <p className="mt-1 max-w-sm text-sm text-foreground/60">Envie o primeiro e ele aparece no Marketplace depois da análise.</p>
                    <Link href="/dashboard/add-site" className="mt-5 inline-flex h-9 items-center gap-1.5 rounded-lg bg-accent px-4 text-[13px] font-medium text-white"><Plus className="h-3.5 w-3.5" /> Publicar site</Link>
                  </div>
                ) : (
                  <ul className="mt-5 divide-y divide-surface-border">
                    {templates.slice(0, 6).map((t, i) => {
                      const live = t.status === "published" || t.status === "approved";
                      const sold = m.salesPerTemplate.get(t.id.toLowerCase()) ?? 0;
                      return (
                        <motion.li key={t.id} initial={{ opacity: 0, x: -8 }} whileInView={{ opacity: 1, x: 0 }} viewport={{ once: true }} transition={{ delay: i * 0.05 }} className="flex items-center gap-4 py-3">
                          <div className="h-12 w-[4.5rem] shrink-0 overflow-hidden rounded-lg border border-surface-border bg-foreground/[0.04]">
                            {t.cover_images?.[0] ? <ProgressiveImage src={t.cover_images[0]} alt="" className="h-full w-full object-cover" /> : null}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <p className="truncate text-sm font-medium">{t.name}</p>
                              <span className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] ${live ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" : "bg-amber-500/10 text-amber-600 dark:text-amber-400"}`}>
                                <span className={`h-1.5 w-1.5 rounded-full ${live ? "bg-emerald-500 motion-safe:animate-pulse" : t.status === "removed" ? "bg-red-500" : t.status === "rejected" ? "bg-foreground/40" : "bg-amber-500"}`} />{live ? "No ar" : t.status === "removed" ? "Removido" : t.status === "rejected" ? "Recusado" : "Em análise"}
                              </span>
                            </div>
                            <p className="mt-0.5 text-xs text-foreground/55">{Number(t.price) > 0 ? brl(Number(t.price)) : "Sob consulta"}</p>
                          </div>
                          <div className="hidden text-right text-xs sm:block">
                            <p className="tabular-nums text-foreground/80">{(Number(t.views) || 0).toLocaleString("pt-BR")} <span className="text-foreground/45">visitas</span></p>
                            <p className="tabular-nums text-foreground/80">{sold} <span className="text-foreground/45">{sold === 1 ? "venda" : "vendas"}</span></p>
                          </div>
                        </motion.li>
                      );
                    })}
                  </ul>
                )}
              </SpotlightCard>
            </motion.div>

            <motion.div {...fade(12)} className="flex flex-col gap-4">
              <SpotlightCard className="p-6" glow="color-mix(in srgb, #f59e0b 14%, transparent)">
                <div className="flex items-baseline justify-between">
                  <h2 className="text-sm font-medium">Reputação</h2>
                  <span className="inline-flex items-center gap-1 text-sm font-semibold"><Star className="h-4 w-4 fill-amber-400 text-amber-400" />{reviews.length ? m.rating.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) : "—"}</span>
                </div>
                <div className="mt-5">
                  {loading ? <HBarChartLoading rows={5} /> : reviews.length ? <HBarChart data={m.ratingDist} color="bg-gradient-to-r from-amber-300 to-amber-500" /> : <p className="py-4 text-center text-sm text-foreground/50">As avaliações dos clientes aparecem aqui.</p>}
                </div>
              </SpotlightCard>

              <SpotlightCard className="p-6">
                <h2 className="text-sm font-medium">Pendências</h2>
                <ul className="mt-4 space-y-2">
                  {[
                    { label: "Ajustes pedidos", value: openAdjustments, href: "/orders?tab=adjustments", icon: PenLine },
                    { label: "Pedidos sob medida", value: pendingRequests, href: "/orders?tab=requests", icon: Inbox },
                  ].map(p => (
                    <li key={p.label}>
                      <Link href={p.href} className="group flex items-center gap-3 rounded-xl border border-surface-border px-3 py-2.5 transition-colors hover:border-foreground/25">
                        <span className={`flex h-8 w-8 items-center justify-center rounded-lg ${p.value ? "bg-accent text-white" : "bg-foreground/[0.05] text-foreground/60"}`}><p.icon className="h-4 w-4" /></span>
                        <span className="flex-1 text-[13px]">{p.label}</span>
                        <span className="text-sm font-semibold tabular-nums">{p.value}</span>
                        <ArrowRight className="h-3.5 w-3.5 text-foreground/40 transition-transform group-hover:translate-x-0.5" />
                      </Link>
                    </li>
                  ))}
                </ul>
              </SpotlightCard>
            </motion.div>
          </div>
        </div>
      </div>
    </MotionConfig>
  );
}
