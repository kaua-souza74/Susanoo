"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import { ArrowRight, CalendarDays, Inbox, MessageSquareText, PenLine, ShoppingBag, WandSparkles } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { ProgressiveImage } from "@/components/ui/progressive-image";
import { PageSkeleton } from "@/components/ui/skeleton";
import CustomSiteRequestsPage from "@/components/workspace/RequestsPage";
import { isProjectCancelled } from "@/lib/project-stage";
import { formatDate } from "@/components/workspace/ProjectAside";

type Tab = "projects" | "adjustments" | "requests";
type Project = { id: string; name: string; client_id: string; description: string | null; cover_url: string | null; created_at: string; status: string | null; deploy_url: string | null };
type MarkerRow = { project_id: string; status: "open" | "done"; created_at: string };

const TABS: { key: Tab; label: string; icon: typeof Inbox }[] = [
  { key: "projects", label: "Projetos", icon: ShoppingBag },
  { key: "adjustments", label: "Ajustes pedidos", icon: PenLine },
  { key: "requests", label: "Sob medida", icon: WandSparkles },
];

const originOf = (p: Project) => (p.description?.includes("Origem: marketplace_template:") ? "Template" : p.description?.includes("custom_site_request") ? "Sob medida" : "Projeto");

export default function OrdersPage() {
  const router = useRouter();
  const params = useSearchParams();
  const tabParam = params.get("tab");
  const tab: Tab = tabParam === "adjustments" || tabParam === "requests" ? tabParam : "projects";
  const [projects, setProjects] = useState<Project[]>([]);
  const [clients, setClients] = useState<Record<string, string>>({});
  const [markers, setMarkers] = useState<MarkerRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!active) return;
      if (!user) { router.replace("/login"); return; }
      const { data: projs, error: projError } = await supabase
        .from("projects")
        .select("id, name, client_id, description, cover_url, created_at, status, deploy_url")
        .eq("developer_id", user.id)
        .order("created_at", { ascending: false });
      if (!active) return;
      if (projError) { setError("Não conseguimos carregar seus pedidos."); setLoading(false); return; }
      const list = (projs ?? []) as Project[];
      setProjects(list);
      const ids = list.map(p => p.id);
      const clientIds = [...new Set(list.map(p => p.client_id))];
      const [profilesRes, markersRes] = await Promise.all([
        clientIds.length ? supabase.from("public_profiles").select("id, name").in("id", clientIds) : Promise.resolve({ data: [] as { id: string; name: string | null }[] }),
        ids.length ? supabase.from("customization_markers").select("project_id, status, created_at").in("project_id", ids) : Promise.resolve({ data: [] as MarkerRow[] }),
      ]);
      if (!active) return;
      setClients(Object.fromEntries(((profilesRes.data ?? []) as { id: string; name: string | null }[]).map(p => [p.id, p.name?.trim() || "Cliente"])));
      setMarkers((markersRes.data ?? []) as MarkerRow[]);
      setLoading(false);
    })();
    return () => { active = false; };
  }, [router]);

  const stats = useMemo(() => {
    const byProject = new Map<string, { open: number; done: number; last: string }>();
    for (const m of markers) {
      const s = byProject.get(m.project_id) ?? { open: 0, done: 0, last: m.created_at };
      if (m.status === "open") s.open += 1; else s.done += 1;
      if (m.created_at > s.last) s.last = m.created_at;
      byProject.set(m.project_id, s);
    }
    return byProject;
  }, [markers]);

  // Compra estornada continua na lista, marcada, mas não conta como trabalho.
  const activeProjects = projects.filter(p => !isProjectCancelled(p));
  const activeIds = new Set(activeProjects.map(p => p.id));
  const activeMarkers = markers.filter(m => activeIds.has(m.project_id));
  const openTotal = activeMarkers.filter(m => m.status === "open").length;
  const withAdjustments = activeProjects
    .filter(p => (stats.get(p.id)?.open ?? 0) + (stats.get(p.id)?.done ?? 0) > 0)
    .sort((a, b) => (stats.get(b.id)?.open ?? 0) - (stats.get(a.id)?.open ?? 0) || (stats.get(b.id)!.last > stats.get(a.id)!.last ? 1 : -1));

  const setTab = (next: Tab) => router.replace(next === "projects" ? "/orders" : `/orders?tab=${next}`, { scroll: false });

  if (loading) return <PageSkeleton />;

  return (
    <MotionConfig>
      <div className="custom-scrollbar w-full flex-1 overflow-y-auto bg-background px-4 pb-24 pt-8 text-foreground sm:px-8 md:pt-10">
        <div className="mx-auto w-full max-w-6xl">
          <header>
            <h1 className="text-2xl font-semibold tracking-[-0.02em]">Pedidos</h1>
            <p className="mt-1 text-sm text-foreground/65">Tudo o que chegou para você: compras dos seus sites, ajustes pedidos pelos clientes e projetos sob medida.</p>
          </header>

          {/* Resumo */}
          <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
            {[
              { label: "Projetos com você", value: activeProjects.length, hint: "Compras e sob medida atribuídos" },
              { label: "Ajustes em aberto", value: openTotal, hint: openTotal ? "Aguardando você" : "Nada pendente", highlight: openTotal > 0 },
              { label: "Ajustes concluídos", value: activeMarkers.length - openTotal, hint: "Marcados como feitos" },
            ].map(s => (
              <div key={s.label} className={`rounded-xl border p-4 ${s.highlight ? "border-accent/35 bg-accent/[0.05]" : "border-surface-border bg-surface"}`}>
                <p className="text-[13px] text-foreground/60">{s.label}</p>
                <p className="mt-1 text-2xl font-semibold tabular-nums">{s.value}</p>
                <p className={`mt-0.5 text-xs ${s.highlight ? "text-accent" : "text-foreground/50"}`}>{s.hint}</p>
              </div>
            ))}
          </div>

          {/* Abas */}
          <div role="tablist" aria-label="Tipo de pedido" className="mt-8 flex gap-1 border-b border-surface-border">
            {TABS.map(t => {
              const active = tab === t.key;
              const badge = t.key === "adjustments" ? openTotal : t.key === "projects" ? activeProjects.length : 0;
              return (
                <button key={t.key} type="button" role="tab" aria-selected={active} onClick={() => setTab(t.key)} className={`relative flex h-10 items-center gap-2 px-3 text-sm transition-colors ${active ? "text-foreground" : "text-foreground/60 hover:text-foreground/80"}`}>
                  <t.icon className="h-4 w-4" /> {t.label}
                  {badge > 0 && <span className={`rounded-full px-1.5 text-[11px] tabular-nums ${t.key === "adjustments" ? "bg-accent text-white" : "bg-foreground/[0.07] text-foreground/60"}`}>{badge}</span>}
                  {active && <motion.span layoutId="orders-tab" className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-foreground" transition={{ type: "spring", stiffness: 500, damping: 40 }} />}
                </button>
              );
            })}
          </div>

          {error && <p role="alert" className="mt-6 rounded-lg border border-red-500/20 p-3 text-sm text-red-500">{error}</p>}

          <AnimatePresence mode="wait">
            <motion.div key={tab} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.18 }} className="mt-6">
              {tab === "projects" && (
                projects.length === 0 ? (
                  <Empty icon={ShoppingBag} title="Nenhum projeto ainda" text="Quando alguém comprar um site seu ou te escolher para um projeto sob medida, ele aparece aqui." cta={{ href: "/dashboard/add-site", label: "Publicar um site" }} />
                ) : (
                  <ul className="divide-y divide-surface-border overflow-hidden rounded-xl border border-surface-border bg-surface">
                    {projects.map(p => {
                      const cancelled = isProjectCancelled(p);
                      const s = cancelled ? undefined : stats.get(p.id);
                      return (
                        <li key={p.id} className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center">
                          <div className="flex min-w-0 flex-1 items-center gap-4">
                            <div className="h-14 w-20 shrink-0 overflow-hidden rounded-lg border border-surface-border bg-foreground/[0.04]">
                              {p.cover_url ? <ProgressiveImage src={p.cover_url} alt="" className="h-full w-full object-cover" /> : <div className="flex h-full items-center justify-center text-sm font-semibold uppercase text-foreground/20">{p.name.slice(0, 2)}</div>}
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <p className="truncate text-[15px] font-medium">{p.name}</p>
                                <span className="shrink-0 rounded-full bg-foreground/[0.06] px-2 py-0.5 text-[11px] text-foreground/60">{originOf(p)}</span>
                                {cancelled && <span className="shrink-0 rounded-full bg-red-500/10 px-2 py-0.5 text-[11px] text-red-600 dark:text-red-400">Cancelado</span>}
                              </div>
                              <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[13px] text-foreground/60">
                                <span>{clients[p.client_id] ?? "Cliente"}</span>
                                <span aria-hidden="true">·</span>
                                <span className="inline-flex items-center gap-1"><CalendarDays className="h-3 w-3" /> {formatDate(p.created_at)}</span>
                                {s && s.open > 0 && <><span aria-hidden="true">·</span><span className="font-medium text-accent">{s.open} {s.open === 1 ? "ajuste aberto" : "ajustes abertos"}</span></>}
                              </p>
                            </div>
                          </div>
                          <div className="flex shrink-0 flex-wrap gap-2">
                            {!cancelled && <Link href={`/projects/${p.id}/customize`} className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-[13px] font-medium transition-opacity ${s && s.open > 0 ? "bg-accent text-white hover:opacity-90" : "text-foreground/75 ring-1 ring-surface-border hover:text-foreground"}`}>
                              <PenLine className="h-3.5 w-3.5" /> Ajustes
                            </Link>}
                            <Link href={`/timeline?project=${p.id}`} className="inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-[13px] text-foreground/75 ring-1 ring-surface-border transition-colors hover:text-foreground">Progresso</Link>
                            <Link href="/chat" aria-label={`Chat sobre ${p.name}`} className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-foreground/70 ring-1 ring-surface-border transition-colors hover:text-foreground"><MessageSquareText className="h-4 w-4" /></Link>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )
              )}

              {tab === "adjustments" && (
                withAdjustments.length === 0 ? (
                  <Empty icon={PenLine} title="Nenhum ajuste pedido" text="Quando um cliente marcar o que quer mudar no site comprado, os pedidos aparecem aqui, organizados por projeto." />
                ) : (
                  <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    {withAdjustments.map(p => {
                      const s = stats.get(p.id)!;
                      const total = s.open + s.done;
                      return (
                        <li key={p.id}>
                          <Link href={`/projects/${p.id}/customize`} className="group block rounded-xl border border-surface-border bg-surface p-4 transition-colors hover:border-foreground/25">
                            <div className="flex items-start justify-between gap-3">
                              <div className="min-w-0">
                                <p className="truncate font-medium">{p.name}</p>
                                <p className="mt-0.5 text-[13px] text-foreground/60">{clients[p.client_id] ?? "Cliente"} · último pedido {formatDate(s.last)}</p>
                              </div>
                              {s.open > 0
                                ? <span className="shrink-0 rounded-full bg-accent px-2 py-0.5 text-xs font-medium text-white">{s.open} {s.open === 1 ? "aberto" : "abertos"}</span>
                                : <span className="shrink-0 rounded-full bg-emerald-500/10 px-2 py-0.5 text-xs font-medium text-emerald-600 dark:text-emerald-400">Tudo feito</span>}
                            </div>
                            <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-foreground/[0.07]">
                              <motion.div className="h-full rounded-full bg-emerald-500" initial={{ width: 0 }} animate={{ width: `${(s.done / total) * 100}%` }} transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }} />
                            </div>
                            <div className="mt-2 flex items-center justify-between text-xs text-foreground/55">
                              <span>{s.done} de {total} feitos</span>
                              <span className="inline-flex items-center gap-1 text-foreground/70 group-hover:text-foreground">Abrir <ArrowRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" /></span>
                            </div>
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                )
              )}

              {tab === "requests" && <CustomSiteRequestsPage embedded />}
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
    </MotionConfig>
  );
}

function Empty({ icon: Icon, title, text, cta }: { icon: typeof Inbox; title: string; text: string; cta?: { href: string; label: string } }) {
  return (
    <div className="flex flex-col items-center rounded-xl border border-dashed border-surface-border px-6 py-16 text-center">
      <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-foreground/[0.05] text-foreground/60"><Icon className="h-5 w-5" /></span>
      <p className="mt-4 font-medium">{title}</p>
      <p className="mt-1 max-w-sm text-sm text-foreground/60">{text}</p>
      {cta && <Link href={cta.href} className="mt-5 inline-flex h-9 items-center rounded-lg bg-foreground px-4 text-[13px] font-medium text-background">{cta.label}</Link>}
    </div>
  );
}
