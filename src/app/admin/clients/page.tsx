"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import { ArrowUpRight, Ban, Calendar, Download, Check, Clock, Copy, ExternalLink, FolderKanban, Mail, MessageSquareText, RefreshCw, Search, ShieldCheck, Trash2, UserPlus, Users, X } from "lucide-react";
import { AiSummaryCard } from "@/components/AiSummaryCard";
import { PageSkeleton, Skeleton } from "@/components/ui/skeleton";
import { CountUp, SpotlightCard } from "@/components/dev-home/effects";
import { BarChart, type Point } from "@/components/dev-home/charts";
import { PROJECT_STAGES, isProjectCancelled, projectStage } from "@/lib/project-stage";

type AccountStatus = "active" | "deactivated" | "deleted";
type Client = { id: string; name: string | null; email: string | null; role: string; created_at: string | null; avatar_url: string | null; verified?: boolean | null; account_status?: AccountStatus };
type ClientProject = {
  id: string; name: string; deploy_url: string | null; status: string | null;
  timeline_requested?: boolean; timeline_steps_count?: number;
  task_progress?: { hasTasks: boolean; progressPercent: number; completedTasks: number; totalTasks: number };
};

const STAGE_COLORS = ["#a78bfa", "#38bdf8", "var(--accent)", "#f59e0b", "#10b981", "#22c55e"];
const DAY = 86400000;
const shortDate = (v?: string | null) => (v ? new Date(v).toLocaleDateString("pt-BR", { day: "numeric", month: "short", year: "numeric" }).replace(".", "") : "—");
function relative(v?: string | null) {
  if (!v) return "";
  const d = Math.floor((Date.now() - new Date(v).getTime()) / DAY);
  if (d <= 0) return "hoje";
  if (d === 1) return "ontem";
  if (d < 30) return `há ${d} dias`;
  const mo = Math.floor(d / 30);
  return mo < 12 ? `há ${mo} ${mo === 1 ? "mês" : "meses"}` : `há ${Math.floor(mo / 12)} ${Math.floor(mo / 12) === 1 ? "ano" : "anos"}`;
}
const ROLE = {
  admin: { label: "Admin", tone: "bg-accent/10 text-accent" },
  developer: { label: "Desenvolvedor", tone: "bg-sky-500/10 text-sky-700 dark:text-sky-300" },
  client: { label: "Cliente", tone: "bg-foreground/[0.06] text-foreground/70" },
} as const;
const roleOf = (role: string) => ROLE[role === "admin" || role === "developer" ? role : "client"];
const norm = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

function Avatar({ c, size = "h-10 w-10 text-sm" }: { c: Client; size?: string }) {
  return (
    <span className={`flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-foreground/[0.07] font-medium text-foreground/80 ${size}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {c.avatar_url ? <img src={c.avatar_url} alt="" className="h-full w-full object-cover" /> : (c.name || c.email || "?").charAt(0).toUpperCase()}
    </span>
  );
}

export default function AdminClients() {
  const [clients, setClients] = useState<Client[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | "client" | "developer" | "admin" | "new">("all");
  const [selected, setSelected] = useState<Client | null>(null);
  const [projects, setProjects] = useState<ClientProject[]>([]);
  const [projectsLoading, setProjectsLoading] = useState(false);
  const [projectsError, setProjectsError] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [now] = useState(() => Date.now());

  const loadClients = useCallback(async () => {
    setRefreshing(true);
    try {
      const res = await fetch("/api/admin/clients", { cache: "no-store" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Não foi possível carregar os clientes.");
      setClients(json.clients || []);
      setLoadError(null);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : "Não foi possível carregar os clientes.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { queueMicrotask(() => void loadClients()); }, [loadClients]);

  const openClient = async (c: Client) => {
    setSelected(c);
    setProjectsLoading(true);
    setProjectsError(null);
    try {
      const res = await fetch(`/api/admin/clients/${c.id}/projects`, { cache: "no-store" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Não foi possível carregar os projetos do cliente.");
      setProjects(json.projects || []);
    } catch (e) {
      setProjectsError(e instanceof Error ? e.message : "Não foi possível carregar os projetos do cliente.");
      setProjects([]);
    } finally {
      setProjectsLoading(false);
    }
  };

  useEffect(() => {
    if (!selected) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setSelected(null); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selected]);

  const copy = (text: string) => {
    void navigator.clipboard.writeText(text);
    setCopied(text);
    setTimeout(() => setCopied(null), 1600);
  };

  const stats = useMemo(() => {
    const recent = clients.filter((c) => c.created_at && now - new Date(c.created_at).getTime() < 30 * DAY).length;
    const prev = clients.filter((c) => c.created_at && now - new Date(c.created_at).getTime() >= 30 * DAY && now - new Date(c.created_at).getTime() < 60 * DAY).length;
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const byDay = new Map<string, number>();
    for (const c of clients) if (c.created_at) { const k = c.created_at.slice(0, 10); byDay.set(k, (byDay.get(k) ?? 0) + 1); }
    const series: Point[] = Array.from({ length: 30 }, (_, i) => {
      const d = new Date(today); d.setDate(d.getDate() - (29 - i));
      return { label: d.toLocaleDateString("pt-BR", { day: "2-digit", month: "short" }).replace(".", ""), value: byDay.get(d.toISOString().slice(0, 10)) ?? 0 };
    });
    return { recent, prev, series, admins: clients.filter((c) => c.role === "admin").length, developers: clients.filter((c) => c.role === "developer").length, withPhoto: clients.filter((c) => c.avatar_url).length };
  }, [clients, now]);

  const list = useMemo(() => {
    const q = norm(query.trim());
    return clients
      .filter((c) => filter === "all" || (filter === "new" ? c.created_at && now - new Date(c.created_at).getTime() < 30 * DAY : roleOf(c.role) === ROLE[filter]))
      .filter((c) => !q || norm(`${c.name ?? ""} ${c.email ?? ""}`).includes(q))
      .sort((a, b) => new Date(b.created_at ?? 0).getTime() - new Date(a.created_at ?? 0).getTime());
  }, [clients, query, filter, now]);

  if (loading) return <PageSkeleton variant="admin-clients" />;

  const growth = stats.prev > 0 ? Math.round(((stats.recent - stats.prev) / stats.prev) * 100) : null;
  const pendingTimelines = projects.filter((p) => p.timeline_requested && !p.timeline_steps_count).length;

  return (
    <MotionConfig>
      <div className="custom-scrollbar flex-1 overflow-y-auto bg-background text-foreground">
        <div className="mx-auto w-full max-w-7xl px-4 pb-24 pt-8 sm:px-8">
          <header className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h1 className="text-3xl font-semibold tracking-[-0.03em]">Clientes</h1>
              <p className="mt-1 text-sm text-foreground/60">Quem se cadastrou, quando, e como estão os projetos de cada um.</p>
            </div>
            <button type="button" onClick={() => void loadClients()} disabled={refreshing} className="inline-flex h-9 items-center gap-2 rounded-lg border border-surface-border px-3 text-sm text-foreground/70 transition-colors hover:bg-foreground/[0.05] disabled:opacity-60">
              <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} /> Atualizar
            </button>
          </header>

          {loadError && <p role="alert" className="mt-6 rounded-xl border border-red-500/25 bg-red-500/5 p-4 text-sm text-red-600 dark:text-red-400">{loadError}</p>}

          <div className="mt-8 grid grid-cols-1 gap-4 lg:grid-cols-3">
            <div className="grid grid-cols-2 gap-3 lg:col-span-1 lg:grid-cols-1">
              <SpotlightCard className="p-5">
                <div className="flex items-center justify-between text-[13px] text-foreground/60">Total de contas <Users className="h-4 w-4" /></div>
                <p className="mt-2 text-3xl font-semibold tracking-tight"><CountUp value={clients.length} /></p>
                <p className="mt-1 text-xs text-foreground/55">{clients.length - stats.developers - stats.admins} clientes, {stats.developers} devs e {stats.admins} {stats.admins === 1 ? "admin" : "admins"}</p>
              </SpotlightCard>
              <SpotlightCard className="p-5">
                <div className="flex items-center justify-between text-[13px] text-foreground/60">Novos em 30 dias <UserPlus className="h-4 w-4" /></div>
                <p className="mt-2 text-3xl font-semibold tracking-tight"><CountUp value={stats.recent} /></p>
                <p className={`mt-1 text-xs ${growth === null ? "text-foreground/55" : growth >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-red-600 dark:text-red-400"}`}>
                  {growth === null ? "Sem base de comparação" : `${growth >= 0 ? "+" : ""}${growth}% em relação aos 30 dias anteriores`}
                </p>
              </SpotlightCard>
            </div>
            <SpotlightCard className="p-6 lg:col-span-2">
              <div className="flex items-baseline justify-between">
                <div>
                  <h2 className="text-sm font-medium">Cadastros por dia</h2>
                  <p className="mt-0.5 text-xs text-foreground/55">Últimos 30 dias</p>
                </div>
                <span className="text-xs tabular-nums text-foreground/55">{stats.recent} no período</span>
              </div>
              <div className="mt-5"><BarChart data={stats.series} height={170} format={(n) => `${n} ${n === 1 ? "cadastro" : "cadastros"}`} /></div>
            </SpotlightCard>
          </div>

          <div className="mt-8 flex flex-wrap items-center gap-3">
            <div className="relative min-w-[240px] flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-foreground/45" />
              <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar por nome ou e-mail" aria-label="Buscar cliente" className="w-full rounded-lg border border-surface-border bg-surface py-2.5 pl-10 pr-3 text-sm placeholder:text-foreground/45 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20" />
            </div>
            <div role="tablist" aria-label="Filtrar clientes" className="flex max-w-full gap-1 overflow-x-auto rounded-lg border border-surface-border bg-surface p-1">
              {([["all", "Todos", clients.length], ["client", "Clientes", clients.length - stats.developers - stats.admins], ["developer", "Devs", stats.developers], ["admin", "Admins", stats.admins], ["new", "Novos", stats.recent]] as const).map(([key, label, n]) => (
                <button key={key} role="tab" aria-selected={filter === key} onClick={() => setFilter(key)} className={`relative shrink-0 rounded-md px-3 py-1.5 text-sm transition-colors ${filter === key ? "text-foreground" : "text-foreground/60 hover:text-foreground"}`}>
                  {filter === key && <motion.span layoutId="client-filter" className="absolute inset-0 rounded-md bg-foreground/[0.08]" transition={{ type: "spring", stiffness: 500, damping: 40 }} />}
                  <span className="relative">{label} <span className="tabular-nums text-foreground/50">{n}</span></span>
                </button>
              ))}
            </div>
          </div>

          <div className="mt-4 overflow-hidden rounded-2xl border border-surface-border bg-surface">
            <div className="hidden grid-cols-[1fr_1fr_140px_110px] gap-4 border-b border-surface-border px-5 py-3 text-xs text-foreground/55 md:grid">
              <span>Conta</span><span>E-mail</span><span>Cadastro</span><span className="text-right">Tipo</span>
            </div>
            {list.length === 0 ? (
              <div className="flex flex-col items-center px-6 py-16 text-center">
                <UserPlus className="h-7 w-7 text-foreground/40" />
                <p className="mt-3 text-sm font-medium">{query ? "Ninguém encontrado com essa busca" : "Nenhum cliente neste filtro"}</p>
                {query && <button type="button" onClick={() => setQuery("")} className="mt-2 text-sm text-accent hover:underline">Limpar busca</button>}
              </div>
            ) : (
              <ul className="divide-y divide-surface-border">
                {list.map((c, i) => (
                  <motion.li key={c.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: Math.min(i, 12) * 0.02 }}>
                    <button type="button" onClick={() => void openClient(c)} className={`grid w-full grid-cols-[1fr_auto] items-center gap-4 px-5 py-3 text-left transition-colors hover:bg-foreground/[0.03] md:grid-cols-[1fr_1fr_140px_110px] ${selected?.id === c.id ? "bg-foreground/[0.04]" : ""}`}>
                      <span className="flex min-w-0 items-center gap-3">
                        <Avatar c={c} size="h-9 w-9 text-sm" />
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-medium">{c.name || "Sem nome"}</span>
                          <span className="block truncate text-xs text-foreground/55 md:hidden">{c.email}</span>
                        </span>
                      </span>
                      <span className="hidden truncate text-sm text-foreground/70 md:block">{c.email || "—"}</span>
                      <span className="hidden text-sm text-foreground/70 md:block" title={shortDate(c.created_at)}>{relative(c.created_at)}</span>
                      <span className="text-right">
                        {c.account_status === "deactivated" ? <span className="inline-flex rounded-full bg-amber-500/10 px-2 py-0.5 text-[11px] text-amber-700 dark:text-amber-300">Desativada</span>
                          : c.account_status === "deleted" ? <span className="inline-flex rounded-full bg-red-500/10 px-2 py-0.5 text-[11px] text-red-600 dark:text-red-400">Excluída</span>
                          : <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] ${roleOf(c.role).tone}`}>{roleOf(c.role).label}</span>}
                      </span>
                    </button>
                  </motion.li>
                ))}
              </ul>
            )}
          </div>
          <p className="mt-3 text-xs text-foreground/50">{list.length} de {clients.length} contas</p>
        </div>

        <AnimatePresence>
          {selected && (
            <>
              <motion.div className="fixed inset-0 z-40 bg-black/40 backdrop-blur-[2px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setSelected(null)} />
              <motion.aside
                role="dialog" aria-modal="true" aria-label={`Detalhes de ${selected.name || "cliente"}`}
                initial={{ x: "100%" }} animate={{ x: 0 }} exit={{ x: "100%" }} transition={{ type: "spring", damping: 32, stiffness: 320 }}
                className="custom-scrollbar fixed inset-y-0 right-0 z-50 flex w-full max-w-md flex-col overflow-y-auto border-l border-surface-border bg-background shadow-2xl"
              >
                <div className="flex items-start justify-between gap-4 border-b border-surface-border p-6">
                  <div className="flex min-w-0 items-center gap-4">
                    <Avatar c={selected} size="h-14 w-14 text-lg" />
                    <div className="min-w-0">
                      <h2 className="truncate text-lg font-semibold">{selected.name || "Sem nome"}</h2>
                      <p className="text-xs text-foreground/55">{roleOf(selected.role).label} · desde {shortDate(selected.created_at)}</p>
                    </div>
                  </div>
                  <button type="button" onClick={() => setSelected(null)} aria-label="Fechar" className="flex h-8 w-8 items-center justify-center rounded-lg text-foreground/60 hover:bg-foreground/[0.06] hover:text-foreground"><X className="h-4 w-4" /></button>
                </div>

                <div className="space-y-6 p-6">
                  <div className="flex gap-2">
                    <Link href="/admin/chat" className="inline-flex h-9 flex-1 items-center justify-center gap-2 rounded-lg bg-accent text-sm font-medium text-white hover:opacity-90"><MessageSquareText className="h-4 w-4" /> Conversar</Link>
                    {selected.email && <a href={`mailto:${selected.email}`} className="inline-flex h-9 items-center justify-center gap-2 rounded-lg border border-surface-border px-3 text-sm text-foreground/75 hover:bg-foreground/[0.05]"><Mail className="h-4 w-4" /> E-mail</a>}
                  </div>

                  <dl className="space-y-3 rounded-xl border border-surface-border p-4 text-sm">
                    <div className="flex items-center gap-3"><Mail className="h-4 w-4 text-foreground/50" /><dd className="min-w-0 flex-1 truncate">{selected.email || "—"}</dd>
                      {selected.email && <button type="button" onClick={() => copy(selected.email!)} aria-label="Copiar e-mail" className="text-foreground/50 hover:text-foreground">{copied === selected.email ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}</button>}
                    </div>
                    <div className="flex items-center gap-3"><Calendar className="h-4 w-4 text-foreground/50" /><dd>Cadastro {relative(selected.created_at)} ({shortDate(selected.created_at)})</dd></div>
                    <div className="flex items-center gap-3 border-t border-surface-border pt-3"><dt className="text-xs text-foreground/55">ID</dt><dd className="min-w-0 flex-1 truncate font-mono text-xs text-foreground/65">{selected.id}</dd>
                      <button type="button" onClick={() => copy(selected.id)} aria-label="Copiar ID" className="text-foreground/50 hover:text-foreground">{copied === selected.id ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}</button>
                    </div>
                  </dl>

                  <section>
                    <div className="mb-3 flex items-center justify-between">
                      <h3 className="flex items-center gap-2 text-sm font-medium"><FolderKanban className="h-4 w-4 text-foreground/55" /> Projetos</h3>
                      <span className="text-xs text-foreground/55">{projectsError ? "—" : `${projects.length}`}</span>
                    </div>
                    {pendingTimelines > 0 && <p className="mb-3 rounded-lg bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-300">{pendingTimelines} {pendingTimelines === 1 ? "projeto pediu" : "projetos pediram"} cronograma e ainda não têm etapas.</p>}
                    {projectsLoading ? (
                      <div role="status" aria-label="Carregando projetos" className="space-y-3">{[0, 1].map((i) => <div key={i} className="rounded-xl border border-surface-border p-4"><Skeleton className="h-4 w-2/3" /><Skeleton className="mt-3 h-2 w-full" /></div>)}</div>
                    ) : projectsError ? (
                      <p role="alert" className="rounded-xl border border-red-500/25 bg-red-500/5 p-4 text-sm text-red-600 dark:text-red-400">{projectsError} <button type="button" onClick={() => void openClient(selected)} className="underline">Tentar de novo</button></p>
                    ) : projects.length === 0 ? (
                      <p className="rounded-xl border border-dashed border-surface-border p-6 text-center text-sm text-foreground/55">Esta conta ainda não comprou nenhum site.</p>
                    ) : (
                      <ul className="space-y-3">
                        {projects.map((p) => {
                          const st = projectStage(p, p.task_progress?.hasTasks, p.task_progress?.progressPercent);
                          const pct = p.task_progress?.hasTasks ? p.task_progress.progressPercent : 0;
                          const url = p.deploy_url && p.deploy_url !== "susanoo-waiting.host" ? (p.deploy_url.startsWith("http") ? p.deploy_url : `https://${p.deploy_url}`) : null;
                          return (
                            <li key={p.id} className="rounded-xl border border-surface-border p-4">
                              <div className="flex items-start justify-between gap-3">
                                <p className="min-w-0 flex-1 truncate text-sm font-medium">{p.name}</p>
                                <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-foreground/[0.06] px-2 py-0.5 text-[11px] text-foreground/75">
                                  <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: isProjectCancelled(p) ? "#ef4444" : STAGE_COLORS[st] }} />{isProjectCancelled(p) ? "Cancelado" : PROJECT_STAGES[st]!.label}
                                </span>
                              </div>
                              <div className="mt-3 flex items-center gap-3">
                                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-foreground/[0.07]"><motion.div className="h-full rounded-full bg-accent" initial={{ width: 0 }} animate={{ width: `${pct}%` }} transition={{ duration: 0.8 }} /></div>
                                <span className="text-xs tabular-nums text-foreground/60">{p.task_progress?.hasTasks ? `${p.task_progress.completedTasks}/${p.task_progress.totalTasks} tarefas` : "Sem tarefas"}</span>
                              </div>
                              <div className="mt-3"><AiSummaryCard target={{ project: p.id }} /></div>
                              <div className="mt-3 flex gap-2">
                                <Link href={`/admin/timeline?project=${p.id}`} className="inline-flex items-center gap-1.5 rounded-lg border border-surface-border px-2.5 py-1.5 text-xs text-foreground/75 hover:bg-foreground/[0.05]"><Clock className="h-3.5 w-3.5" /> Cronograma</Link>
                                {url && <a href={url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-lg border border-surface-border px-2.5 py-1.5 text-xs text-foreground/75 hover:bg-foreground/[0.05]"><ExternalLink className="h-3.5 w-3.5" /> Ver site</a>}
                                <button type="button" onClick={() => copy(p.id)} className="ml-auto inline-flex items-center gap-1 text-xs text-foreground/50 hover:text-foreground">{copied === p.id ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />} ID</button>
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </section>
                  <Link href="/admin/deploy" className="inline-flex items-center gap-1 text-xs text-foreground/60 hover:text-foreground">Abrir Publicação <ArrowUpRight className="h-3 w-3" /></Link>
                  <BadgeActions key={`b-${selected.id}`} clientId={selected.id} />
                  {selected.role !== "admin" && <AccountActions key={selected.id} client={selected} onChanged={(status) => { setSelected({ ...selected, account_status: status }); setClients((list) => list.map((c) => (c.id === selected.id ? { ...c, account_status: status } : c))); }} />}
                </div>
              </motion.aside>
            </>
          )}
        </AnimatePresence>
      </div>
    </MotionConfig>
  );
}

/** Desativar bloqueia o login e guarda tudo. Excluir apaga os dados pessoais e mantém compras e pagamentos. */
type BadgeState = { verified: boolean; team_member: boolean; eligible: boolean; criteria: { sales: number; rating: number; reviews: number; refunds_90d: number; account_days: number; profile_complete: boolean } };

/** Selos do perfil: mostra os critérios do Verificado e deixa a equipe dar ou tirar. */
function BadgeActions({ clientId }: { clientId: string }) {
  const [state, setState] = useState<BadgeState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    fetch(`/api/admin/clients/${clientId}/badges`).then((r) => r.json()).then((json) => { if (active && !json.error) setState(json); }).catch(() => {});
    return () => { active = false; };
  }, [clientId]);
  const toggle = async (key: "verified" | "team_member") => {
    if (!state) return;
    setBusy(true); setError(null);
    const res = await fetch(`/api/admin/clients/${clientId}/badges`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ [key]: !state[key] }) });
    const json = await res.json().catch(() => ({}));
    if (res.ok) setState({ ...state, [key]: !state[key] }); else setError(json.error || "Não foi possível salvar.");
    setBusy(false);
  };
  if (!state) return null;
  const c = state.criteria;
  const rows: Array<[string, boolean]> = [
    [`${c.sales} de 5 vendas`, c.sales >= 5],
    [`Nota ${c.rating.toFixed(1)} (mín. 4,5) com ${c.reviews} de 3 avaliações`, c.rating >= 4.5 && c.reviews >= 3],
    [`${c.refunds_90d} reembolso(s) em 90 dias`, c.refunds_90d === 0],
    [`Conta com ${c.account_days} de 30 dias`, c.account_days >= 30],
    ["Perfil com foto e descrição", c.profile_complete],
  ];
  return (
    <div className="mt-6 rounded-xl border border-surface-border p-4">
      <p className="text-sm font-medium">Selos</p>
      <ul className="mt-2 space-y-1 text-xs">
        {rows.map(([label, ok]) => <li key={label} className={ok ? "text-emerald-400" : "text-foreground/55"}>{ok ? "✓" : "○"} {label}</li>)}
      </ul>
      <p className="mt-2 text-xs text-foreground/55">{state.eligible ? "Cumpre todos os critérios do Verificado." : "Ainda não cumpre todos os critérios."} Verificado paga 8% de taxa em vez de 12%.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" disabled={busy} onClick={() => void toggle("verified")} className="h-9 rounded-lg border border-surface-border px-3 text-sm hover:bg-foreground/[0.05] disabled:opacity-50">{state.verified ? "Tirar Verificado" : "Dar Verificado"}</button>
        <button type="button" disabled={busy} onClick={() => void toggle("team_member")} className="h-9 rounded-lg border border-surface-border px-3 text-sm hover:bg-foreground/[0.05] disabled:opacity-50">{state.team_member ? "Tirar Equipe Susanoo" : "Dar Equipe Susanoo"}</button>
      </div>
      {error ? <p role="alert" className="mt-2 text-xs text-red-400">{error}</p> : null}
    </div>
  );
}

function AccountActions({ client, onChanged }: { client: Client; onChanged: (status: AccountStatus) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [typed, setTyped] = useState("");
  const status = client.account_status ?? "active";

  const run = async (action: "deactivate" | "reactivate" | "delete") => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/clients/${client.id}/status`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, confirm: action === "delete" ? typed.trim().toLowerCase() : undefined }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Não foi possível atualizar a conta.");
      onChanged(action === "delete" ? "deleted" : action === "deactivate" ? "deactivated" : "active");
      setConfirming(false);
      setTyped("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível atualizar a conta.");
    } finally {
      setBusy(false);
    }
  };

  if (status === "deleted") {
    return <p className="rounded-xl border border-surface-border p-4 text-sm text-foreground/60">Esta conta foi excluída. Os registros de compra e pagamento continuam guardados.</p>;
  }

  return (
    <section className="rounded-xl border border-surface-border p-4">
      <h3 className="text-sm font-medium">Conta</h3>
      <p className="mt-1 text-xs leading-relaxed text-foreground/60">
        {status === "deactivated" ? "Desativada: a pessoa não consegue entrar. Os dados continuam guardados." : "Ativa. Desativar bloqueia o login e guarda tudo; dá para reativar depois."}
        {" "}"Baixar dados" gera o arquivo para enviar à pessoa pelo chat quando ela pedir os dados dela.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        {status === "deactivated" ? (
          <button type="button" disabled={busy} onClick={() => void run("reactivate")} className="inline-flex h-9 items-center gap-2 rounded-lg border border-surface-border px-3 text-sm hover:bg-foreground/[0.05] disabled:opacity-50"><ShieldCheck className="h-4 w-4" /> Reativar</button>
        ) : (
          <button type="button" disabled={busy} onClick={() => void run("deactivate")} className="inline-flex h-9 items-center gap-2 rounded-lg border border-surface-border px-3 text-sm hover:bg-foreground/[0.05] disabled:opacity-50"><Ban className="h-4 w-4" /> Desativar</button>
        )}
        <a href={`/api/admin/clients/${client.id}/export`} download className="inline-flex h-9 items-center gap-2 rounded-lg border border-surface-border px-3 text-sm hover:bg-foreground/[0.05]"><Download className="h-4 w-4" /> Baixar dados</a>
        {!confirming && <button type="button" disabled={busy} onClick={() => setConfirming(true)} className="inline-flex h-9 items-center gap-2 rounded-lg px-3 text-sm text-red-600 hover:bg-red-500/10 disabled:opacity-50 dark:text-red-400"><Trash2 className="h-4 w-4" /> Excluir conta</button>}
      </div>
      {confirming && (
        <div className="mt-3 rounded-lg border border-red-500/25 bg-red-500/5 p-3">
          <p className="text-xs leading-relaxed text-foreground/75">Apaga nome, e-mail, foto e dados do perfil e bloqueia o login para sempre. Compras e pagamentos ficam guardados, sem identificar a pessoa. Não dá para desfazer.</p>
          <label htmlFor="confirm-delete" className="mt-3 block text-xs text-foreground/65">Digite <strong>excluir</strong> para confirmar</label>
          <input id="confirm-delete" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" className="mt-1 h-9 w-full rounded-lg border border-surface-border bg-background px-3 text-sm outline-none focus:border-red-500/60" />
          <div className="mt-3 flex gap-2">
            <button type="button" disabled={busy || typed.trim().toLowerCase() !== "excluir"} onClick={() => void run("delete")} className="inline-flex h-9 items-center gap-2 rounded-lg bg-red-600 px-3 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-40"><Trash2 className="h-4 w-4" /> Excluir de vez</button>
            <button type="button" disabled={busy} onClick={() => { setConfirming(false); setTyped(""); }} className="h-9 rounded-lg px-3 text-sm text-foreground/65 hover:text-foreground">Cancelar</button>
          </div>
        </div>
      )}
      {error && <p role="alert" className="mt-3 text-xs text-red-600 dark:text-red-400">{error}</p>}
    </section>
  );
}
