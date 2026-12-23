"use client";
import { isProjectCancelled } from "@/lib/project-stage";
import { SelectMenu } from "@/components/ui/select-menu";

import { use, useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowLeft, Camera, Check, Circle, CircleHelp, ExternalLink, FileText, Hand, LoaderCircle, MapPin, MessageCircle,
  Paperclip, PenLine, RefreshCw, RotateCcw, Square, Trash2, Type, Upload, X,
} from "lucide-react";
import { supabase } from "@/lib/supabase";
import { isUserAdmin } from "@/lib/admin/access";

/* ---------- Tipos ---------- */

type Kind = "pin" | "circle" | "rect" | "pen" | "text";
type Tool = Kind | "hand";
type Point = [number, number];
type Geometry = { x: number; y: number; w?: number; h?: number; points?: Point[]; strokes?: Point[][] };
type Attachment = { path: string; name: string; type: string };
type Marker = {
  id: string; project_id: string; capture_id: string; author_id: string; kind: Kind; geometry: Geometry;
  color: string; comment: string; attachments: Attachment[]; status: "open" | "done"; created_at: string;
};
type Capture = { id: string; page_url: string; image_path: string; width: number | null; height: number | null; created_at: string };
type Project = { id: string; name: string; client_id: string; developer_id: string | null; deploy_url: string | null; status: string | null };

const BUCKET = "customization_files";
const COLORS = ["#ef4444", "#f59e0b", "#10b981", "#3b82f6"];
const TOOLS: { key: Tool; label: string; hint: string; icon: typeof MapPin; shortcut: string }[] = [
  { key: "hand", label: "Navegar", hint: "Rolar sem marcar", icon: Hand, shortcut: "V" },
  { key: "pin", label: "Comentário", hint: "Clique num ponto e descreva", icon: MapPin, shortcut: "C" },
  { key: "circle", label: "Círculo", hint: "Arraste para circular", icon: Circle, shortcut: "O" },
  { key: "rect", label: "Área", hint: "Arraste para marcar uma área", icon: Square, shortcut: "R" },
  { key: "pen", label: "Caneta", hint: "Desenhe livremente", icon: PenLine, shortcut: "P" },
  { key: "text", label: "Texto", hint: "Escreva direto na página", icon: Type, shortcut: "T" },
];
// Um tutorial por compra: aparece na primeira vez que o cliente abre cada projeto.
const tutorialKey = (projectId: string) => `susanoo:customize-tutorial-seen:${projectId}`;
const round = (n: number) => Math.round(Math.min(1, Math.max(0, n)) * 10000) / 10000;

/** Ponto onde o número da marcação aparece. */
function anchorOf(m: { kind: Kind; geometry: Geometry }): Point {
  const g = m.geometry;
  if (m.kind === "pen" && g.points?.length) return g.points[0]!;
  return [g.x, g.y];
}

/* ---------- Tutorial ---------- */

const TUTORIAL = [
  { icon: MapPin, title: "Aponte o que quer mudar", text: "Escolha uma ferramenta e marque direto na página: um comentário num ponto, um círculo, uma área ou um rabisco." },
  { icon: PenLine, title: "Escreva com a caneta", text: "Com a caneta você desenha e escreve à mão por cima da página, com o mouse, o dedo ou uma caneta de tablet. Os traços feitos em sequência viram uma marcação só." },
  { icon: MessageCircle, title: "Explique do seu jeito", text: "Cada marcação vira um item na lista ao lado. Escreva o que deve mudar, como se estivesse falando com a gente." },
  { icon: Paperclip, title: "Mande seus materiais", text: "Anexe logo, fotos e referências na marcação certa. O desenvolvedor recebe tudo organizado e vai marcando o que já fez." },
];

function Tutorial({ onClose }: { onClose: () => void }) {
  const [i, setI] = useState(0);
  const step = TUTORIAL[i]!;
  const last = i === TUTORIAL.length - 1;
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-[80] flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="tutorial-title">
      <motion.div initial={{ y: 16, scale: 0.98 }} animate={{ y: 0, scale: 1 }} exit={{ y: 8, opacity: 0 }} transition={{ type: "spring", stiffness: 380, damping: 32 }} className="w-full max-w-md overflow-hidden rounded-2xl border border-surface-border bg-surface shadow-2xl">
        <div className="relative flex h-36 items-center justify-center bg-[radial-gradient(70%_120%_at_50%_0%,color-mix(in_srgb,var(--accent)_22%,transparent),transparent)]">
          <AnimatePresence mode="wait">
            <motion.span key={i} initial={{ scale: 0.6, opacity: 0, rotate: -8 }} animate={{ scale: 1, opacity: 1, rotate: 0 }} exit={{ scale: 0.8, opacity: 0 }} transition={{ type: "spring", stiffness: 420, damping: 24 }} className="flex h-16 w-16 items-center justify-center rounded-2xl bg-accent text-white shadow-lg shadow-accent/30">
              <step.icon className="h-7 w-7" />
            </motion.span>
          </AnimatePresence>
        </div>
        <div className="p-6">
          <p className="text-xs text-foreground/55">{i + 1} de {TUTORIAL.length}</p>
          <AnimatePresence mode="wait">
            <motion.div key={i} initial={{ opacity: 0, x: 10 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -10 }} transition={{ duration: 0.2 }}>
              <h2 id="tutorial-title" className="mt-1 text-lg font-semibold text-foreground">{step.title}</h2>
              <p className="mt-2 text-sm leading-relaxed text-foreground/65">{step.text}</p>
            </motion.div>
          </AnimatePresence>
          <div className="mt-6 flex items-center justify-between">
            <div className="flex gap-1.5">{TUTORIAL.map((_, k) => <span key={k} className={`h-1.5 rounded-full transition-all ${k === i ? "w-5 bg-accent" : "w-1.5 bg-foreground/15"}`} />)}</div>
            <div className="flex items-center gap-2">
              {!last && <button type="button" onClick={onClose} className="h-9 rounded-lg px-3 text-[13px] text-foreground/60 hover:text-foreground">Pular</button>}
              <button type="button" onClick={() => (last ? onClose() : setI(i + 1))} className="h-9 rounded-lg bg-accent px-4 text-[13px] font-medium text-white transition-opacity hover:opacity-90">{last ? "Começar a marcar" : "Próximo"}</button>
            </div>
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
}

/* ---------- Desenho de uma marcação ---------- */

function MarkerShape({ m, w, h, active }: { m: Pick<Marker, "kind" | "geometry" | "color" | "comment" | "status">; w: number; h: number; active: boolean }) {
  const g = m.geometry;
  const stroke = m.status === "done" ? "#10b981" : m.color;
  const sw = active ? 4 : 3;
  const shape = (() => {
    switch (m.kind) {
      case "rect": return <rect x={g.x * w} y={g.y * h} width={(g.w ?? 0) * w} height={(g.h ?? 0) * h} rx={6} fill={`${stroke}14`} stroke={stroke} strokeWidth={sw} vectorEffect="non-scaling-stroke" />;
      case "circle": return <ellipse cx={(g.x + (g.w ?? 0) / 2) * w} cy={(g.y + (g.h ?? 0) / 2) * h} rx={((g.w ?? 0) / 2) * w} ry={((g.h ?? 0) / 2) * h} fill="none" stroke={stroke} strokeWidth={sw} vectorEffect="non-scaling-stroke" />;
      case "pen": return <>{(g.strokes?.length ? g.strokes : [g.points ?? []]).map((line, index) => <polyline key={index} points={line.map(([x, y]) => `${x * w},${y * h}`).join(" ")} fill="none" stroke={stroke} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />)}</>;
      default: return null;
    }
  })();
  return <g opacity={m.status === "done" && !active ? 0.55 : 1}>{shape}</g>;
}

/* ---------- Página ---------- */

export default function CustomizeStudio({ params }: { params: Promise<{ id: string }> }) {
  const { id: projectId } = use(params);
  const [userId, setUserId] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [project, setProject] = useState<Project | null>(null);
  const [captures, setCaptures] = useState<Capture[]>([]);
  const [captureId, setCaptureId] = useState<string | null>(null);
  const [imageUrls, setImageUrls] = useState<Record<string, string>>({});
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null);
  const [markers, setMarkers] = useState<Marker[]>([]);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tool, setTool] = useState<Tool>("pin");
  const [color, setColor] = useState(COLORS[0]!);
  const [draft, setDraft] = useState<{ kind: Kind; geometry: Geometry } | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [filter, setFilter] = useState<"open" | "done" | "all">("open");
  const [showTutorial, setShowTutorial] = useState(false);
  // A caneta junta os traços feitos em sequência num desenho só, para dar para escrever palavras.
  const penStrokes = useRef<Point[][]>([]);
  const penTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [penDrawing, setPenDrawing] = useState<Point[][]>([]);
  const stageRef = useRef<HTMLDivElement>(null);
  const startRef = useRef<Point | null>(null);

  const isDeveloper = !!project && project.developer_id === userId;
  const canMark = !!project && !isProjectCancelled(project) && (project.client_id === userId || isAdmin);
  const capture = captures.find(c => c.id === captureId) ?? null;
  const visibleMarkers = markers.filter(m => m.capture_id === captureId);
  const numbered = useMemo(() => new Map(visibleMarkers.map((m, i) => [m.id, i + 1])), [visibleMarkers]);
  const listed = visibleMarkers.filter(m => filter === "all" || m.status === filter);
  const openCount = visibleMarkers.filter(m => m.status === "open").length;
  const doneCount = visibleMarkers.length - openCount;

  const signCapture = useCallback(async (c: Capture) => {
    const { data } = await supabase.storage.from(BUCKET).createSignedUrl(c.image_path, 60 * 60);
    if (data?.signedUrl) setImageUrls(prev => ({ ...prev, [c.id]: data.signedUrl }));
  }, []);

  const receiveCaptures = useCallback(async (res: Response, fallback: string) => {
    const json = await res.json().catch(() => ({}));
    const list = Array.isArray(json.captures) ? (json.captures as Capture[]) : [];
    if (!res.ok || !list.length) throw new Error(json.error || fallback);
    setCaptures(prev => [...prev, ...list]);
    setCaptureId(list[0]!.id);
    setNatural(null);
    await Promise.all(list.map(signCapture));
  }, [signCapture]);

  const requestCapture = useCallback(async () => {
    setCapturing(true);
    setError(null);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch("/api/customization/capture", {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${session?.access_token ?? ""}` },
        body: JSON.stringify({ project_id: projectId }),
      });
      await receiveCaptures(res, "Não conseguimos capturar a página.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não conseguimos capturar a página.");
    } finally {
      setCapturing(false);
    }
  }, [projectId, receiveCaptures]);

  const uploadPrints = async (files: FileList | null) => {
    if (!files?.length) return;
    setCapturing(true);
    setError(null);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const form = new FormData();
      form.set("project_id", projectId);
      Array.from(files).slice(0, 8).forEach(f => form.append("files", f));
      const res = await fetch("/api/customization/upload", { method: "POST", headers: { authorization: `Bearer ${session?.access_token ?? ""}` }, body: form });
      await receiveCaptures(res, "Não conseguimos enviar as imagens.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não conseguimos enviar as imagens.");
    } finally {
      setCapturing(false);
    }
  };

  useEffect(() => {
    let active = true;
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!active) return;
      if (!user) { window.location.replace("/login"); return; }
      setUserId(user.id);
      setIsAdmin(isUserAdmin(user));
      const { data: proj } = await supabase.from("projects").select("id, name, client_id, developer_id, deploy_url, status").eq("id", projectId).maybeSingle();
      if (!active) return;
      if (!proj) { setNotFound(true); setLoading(false); return; }
      setProject(proj as Project);
      const [{ data: caps }, { data: marks }] = await Promise.all([
        supabase.from("customization_captures").select("*").eq("project_id", projectId).order("created_at"),
        supabase.from("customization_markers").select("*").eq("project_id", projectId).order("created_at"),
      ]);
      if (!active) return;
      const list = (caps ?? []) as Capture[];
      setCaptures(list);
      setMarkers((marks ?? []) as Marker[]);
      const latest = list[list.length - 1];
      if (latest) { setCaptureId(latest.id); void signCapture(latest); }
      setLoading(false);
      const isClient = proj.client_id === user.id && !isProjectCancelled(proj);
      try { if (isClient && !localStorage.getItem(tutorialKey(projectId))) setShowTutorial(true); } catch { /* sem storage, sem tutorial */ }
      if (isClient && list.length === 0) void requestCapture();
    })();
    return () => { active = false; };
  }, [projectId, signCapture, requestCapture]);

  // Atalhos de teclado para as ferramentas.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) return;
      if (e.key === "Escape") { setActiveId(null); setDraft(null); return; }
      const t = TOOLS.find(x => x.shortcut.toLowerCase() === e.key.toLowerCase());
      if (t && canMark) setTool(t.key);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [canMark]);

  const closeTutorial = () => {
    setShowTutorial(false);
    try { localStorage.setItem(tutorialKey(projectId), "1"); } catch { /* ok */ }
  };

  /* ----- desenho ----- */

  const pointFrom = (e: ReactPointerEvent): Point | null => {
    const el = stageRef.current;
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return [round((e.clientX - r.left) / r.width), round((e.clientY - r.top) / r.height)];
  };

  const onPointerDown = (e: ReactPointerEvent) => {
    if (!canMark || tool === "hand" || !captureId || e.button !== 0) return;
    const p = pointFrom(e);
    if (!p) return;
    if (tool === "pin" || tool === "text") { void createMarker({ kind: tool, geometry: { x: p[0], y: p[1] } }); return; }
    if (penTimer.current) { clearTimeout(penTimer.current); penTimer.current = null; }
    e.currentTarget.setPointerCapture(e.pointerId);
    startRef.current = p;
    setDraft(tool === "pen" ? { kind: "pen", geometry: { x: p[0], y: p[1], points: [p] } } : { kind: tool, geometry: { x: p[0], y: p[1], w: 0, h: 0 } });
  };

  const onPointerMove = (e: ReactPointerEvent) => {
    if (!draft || !startRef.current) return;
    const p = pointFrom(e);
    if (!p) return;
    const s = startRef.current;
    if (draft.kind === "pen") {
      const pts = draft.geometry.points ?? [];
      const last = pts[pts.length - 1];
      if (last && Math.hypot(last[0] - p[0], last[1] - p[1]) < 0.002) return;
      setDraft({ ...draft, geometry: { ...draft.geometry, points: [...pts, p].slice(0, 300) } });
    } else {
      setDraft({ ...draft, geometry: { x: Math.min(s[0], p[0]), y: Math.min(s[1], p[1]), w: round(Math.abs(p[0] - s[0])), h: round(Math.abs(p[1] - s[1])) } });
    }
  };

  const onPointerUp = () => {
    const d = draft;
    startRef.current = null;
    setDraft(null);
    if (!d) return;
    if (d.kind === "pen") {
      // Um toque curto também vale: é o pingo do "i" ou um ponto final.
      const line = d.geometry.points ?? [];
      if (line.length && penStrokes.current.length < 40) penStrokes.current = [...penStrokes.current, line.length > 1 ? line : [line[0]!, line[0]!]];
      setPenDrawing([...penStrokes.current]);
      penTimer.current = setTimeout(flushPen, 1200);
      return;
    }
    const tooSmall = (d.geometry.w ?? 0) < 0.01 && (d.geometry.h ?? 0) < 0.005;
    if (!tooSmall) void createMarker(d);
  };

  const createMarker = async (d: { kind: Kind; geometry: Geometry }) => {
    if (!captureId || !userId) return;
    const tempId = `temp-${crypto.randomUUID()}`;
    const optimistic: Marker = { id: tempId, project_id: projectId, capture_id: captureId, author_id: userId, kind: d.kind, geometry: d.geometry, color, comment: "", attachments: [], status: "open", created_at: new Date().toISOString() };
    setMarkers(prev => [...prev, optimistic]);
    setActiveId(tempId);
    setFilter(f => (f === "done" ? "open" : f));
    const { data, error: err } = await supabase.from("customization_markers").insert({ project_id: projectId, capture_id: captureId, kind: d.kind, geometry: d.geometry, color }).select("*").single();
    if (err || !data) {
      setMarkers(prev => prev.filter(m => m.id !== tempId));
      setError("Não deu para salvar a marcação. Tente de novo.");
      return;
    }
    setMarkers(prev => prev.map(m => (m.id === tempId ? (data as Marker) : m)));
    setActiveId(cur => (cur === tempId ? data.id : cur));
  };

  // A caneta junta os traços feitos em sequência num desenho só, para dar para escrever palavras.
  const flushPen = () => {
    if (penTimer.current) { clearTimeout(penTimer.current); penTimer.current = null; }
    const strokes = penStrokes.current;
    if (!strokes.length) return;
    penStrokes.current = [];
    setPenDrawing([]);
    const [x, y] = strokes[0]![0]!;
    void createMarker({ kind: "pen", geometry: { x, y, points: strokes[0], strokes } });
  };
  useEffect(() => { if (tool !== "pen" && penStrokes.current.length) flushPen(); });

  const updateMarker = async (id: string, patch: Partial<Pick<Marker, "comment" | "status" | "attachments">>) => {
    setMarkers(prev => prev.map(m => (m.id === id ? { ...m, ...patch } : m)));
    if (id.startsWith("temp-")) return;
    const { error: err } = await supabase.from("customization_markers").update(patch).eq("id", id);
    if (err) setError("Não deu para salvar a alteração.");
  };

  const deleteMarker = async (id: string) => {
    const before = markers;
    setMarkers(prev => prev.filter(m => m.id !== id));
    if (activeId === id) setActiveId(null);
    if (id.startsWith("temp-")) return;
    const { error: err } = await supabase.from("customization_markers").delete().eq("id", id);
    if (err) { setMarkers(before); setError("Não deu para apagar a marcação."); }
  };

  const undoLast = () => {
    if (penStrokes.current.length) {
      penStrokes.current = penStrokes.current.slice(0, -1);
      setPenDrawing([...penStrokes.current]);
      return;
    }
    const mine = visibleMarkers.filter(m => m.author_id === userId);
    const last = mine[mine.length - 1];
    if (last) void deleteMarker(last.id);
  };

  const focusMarker = (m: Marker) => {
    setActiveId(m.id);
    const el = stageRef.current;
    const scroller = el?.parentElement;
    if (!el || !scroller) return;
    const [, ay] = anchorOf(m);
    scroller.scrollTo({ top: Math.max(0, ay * el.offsetHeight - scroller.clientHeight / 3), behavior: "smooth" });
  };

  /* ----- render ----- */

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center text-sm text-foreground/60"><LoaderCircle className="mr-2 h-4 w-4 animate-spin" /> Abrindo seu site…</div>
    );
  }
  if (notFound || !project) {
    return (
      <div className="mx-auto max-w-md px-6 py-24 text-center">
        <h1 className="text-xl font-semibold text-foreground">Projeto não encontrado</h1>
        <p className="mt-2 text-sm text-foreground/60">Ele pode ter sido removido ou você não tem acesso a ele.</p>
        <Link href="/projects" className="mt-6 inline-flex h-10 items-center rounded-lg bg-foreground px-4 text-sm font-medium text-background">Voltar para Minhas compras</Link>
      </div>
    );
  }

  const imgSrc = captureId ? imageUrls[captureId] : undefined;
  const w = natural?.w ?? capture?.width ?? 1440;
  const h = natural?.h ?? capture?.height ?? 900;
  const activeTool = TOOLS.find(t => t.key === tool)!;

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col">
      <AnimatePresence>{showTutorial && <Tutorial onClose={closeTutorial} />}</AnimatePresence>

      {/* Cabeçalho */}
      <header className="flex shrink-0 flex-wrap items-center gap-3 border-b border-surface-border px-4 py-3 sm:px-6">
        <Link href="/projects" className="flex h-9 w-9 items-center justify-center rounded-lg text-foreground/60 transition-colors hover:bg-foreground/[0.05] hover:text-foreground" aria-label="Voltar para Minhas compras"><ArrowLeft className="h-4 w-4" /></Link>
        <div className="min-w-0">
          <h1 className="truncate text-[15px] font-semibold text-foreground">Personalizar {project.name}</h1>
          <p className="text-xs text-foreground/55">{isDeveloper ? "Pedidos de ajuste do cliente" : "Marque na página o que você quer mudar"}</p>
        </div>
        <div className="ml-auto flex items-center gap-2">
          {captures.length > 1 && (
            <SelectMenu ariaLabel="Página" className="min-w-48" triggerClassName="h-9 rounded-lg px-2.5 text-[13px]" value={captureId ?? ""} onChange={v => { setCaptureId(v); setNatural(null); const c = captures.find(x => x.id === v); if (c && !imageUrls[c.id]) void signCapture(c); }} options={captures.map((c, i) => ({ value: c.id, label: captureLabel(c, i), hint: new Date(c.created_at).toLocaleDateString("pt-BR", { day: "2-digit", month: "short" }) }))} />
          )}
          {capture && !capture.page_url.startsWith("print:") && <a href={capture.page_url} target="_blank" rel="noopener noreferrer" className="hidden h-9 items-center gap-1.5 rounded-lg border border-surface-border bg-surface px-3 text-[13px] text-foreground/75 transition-colors hover:text-foreground sm:inline-flex">Abrir site <ExternalLink className="h-3.5 w-3.5" /></a>}
          <Link href="/chat" className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-surface-border bg-surface px-3 text-[13px] text-foreground/75 transition-colors hover:text-foreground"><MessageCircle className="h-3.5 w-3.5" /> Chat</Link>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        {/* Área de marcação */}
        <div className="relative flex min-h-0 flex-1 flex-col bg-foreground/[0.025]">
          {canMark && capture && (
            <div className="pointer-events-none absolute inset-x-0 top-4 z-20 flex justify-center px-4">
              <div className="pointer-events-auto flex items-center gap-1 rounded-2xl border border-surface-border bg-surface/95 p-1.5 shadow-xl backdrop-blur-md" role="toolbar" aria-label="Ferramentas de marcação">
                {TOOLS.map(t => {
                  const active = tool === t.key;
                  return (
                    <button key={t.key} type="button" onClick={() => setTool(t.key)} title={`${t.label} (${t.shortcut})`} aria-label={t.label} aria-pressed={active} className={`relative flex h-9 w-9 items-center justify-center rounded-xl transition-colors ${active ? "text-white" : "text-foreground/65 hover:bg-foreground/[0.06] hover:text-foreground"}`}>
                      {active && <motion.span layoutId="customize-tool" className="absolute inset-0 rounded-xl bg-accent" transition={{ type: "spring", stiffness: 500, damping: 36 }} />}
                      <t.icon className="relative h-4 w-4" />
                    </button>
                  );
                })}
                <span className="mx-1 h-6 w-px bg-surface-border" />
                {COLORS.map(c => (
                  <button key={c} type="button" onClick={() => setColor(c)} aria-label={`Cor ${c}`} aria-pressed={color === c} className="flex h-9 w-7 items-center justify-center">
                    <span className={`h-4 w-4 rounded-full transition-transform ${color === c ? "scale-125 ring-2 ring-foreground/30 ring-offset-2 ring-offset-surface" : "hover:scale-110"}`} style={{ backgroundColor: c }} />
                  </button>
                ))}
                <span className="mx-1 h-6 w-px bg-surface-border" />
                <button type="button" onClick={undoLast} title="Desfazer a última marcação" aria-label="Desfazer" className="flex h-9 w-9 items-center justify-center rounded-xl text-foreground/65 hover:bg-foreground/[0.06] hover:text-foreground"><RotateCcw className="h-4 w-4" /></button>
                <button type="button" onClick={() => setShowTutorial(true)} title="Como usar" aria-label="Ver tutorial" className="flex h-9 w-9 items-center justify-center rounded-xl text-foreground/65 hover:bg-foreground/[0.06] hover:text-foreground"><CircleHelp className="h-4 w-4" /></button>
              </div>
            </div>
          )}

          <div className="custom-scrollbar min-h-0 flex-1 overflow-auto px-4 pb-10 pt-20 sm:px-8">
            {!capture ? (
              <div className="mx-auto flex max-w-md flex-col items-center py-16 text-center">
                <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-accent/10 text-accent">{capturing ? <LoaderCircle className="h-6 w-6 animate-spin" /> : <Camera className="h-6 w-6" />}</span>
                <h2 className="mt-5 text-lg font-semibold text-foreground">{capturing ? "Preparando as páginas…" : canMark ? "Vamos preparar seu site para marcar" : "Envie as telas do site"}</h2>
                <p className="mt-2 text-sm leading-relaxed text-foreground/60">{capturing ? "Leva uns segundos." : canMark ? "Se o site estiver no ar, fotografamos a página inteira. Se não, usamos as imagens do template, ou você envia prints." : "O site não está publicado? Envie prints das páginas para o cliente marcar o que quer mudar."}</p>
                {!capturing && (
                  <div className="mt-6 flex flex-wrap justify-center gap-2">
                    {canMark && <button type="button" onClick={() => void requestCapture()} className="inline-flex h-10 items-center gap-2 rounded-lg bg-accent px-4 text-sm font-medium text-white hover:opacity-90"><Camera className="h-4 w-4" /> Preparar páginas</button>}
                    <PrintUpload onFiles={uploadPrints} primary={!canMark} />
                  </div>
                )}
              </div>
            ) : (
              <div className="mx-auto w-full max-w-[1100px]">
                <div
                  ref={stageRef}
                  onPointerDown={onPointerDown}
                  onPointerMove={onPointerMove}
                  onPointerUp={onPointerUp}
                  onPointerCancel={onPointerUp}
                  className={`relative select-none overflow-hidden rounded-xl border border-surface-border bg-surface shadow-[0_30px_80px_-40px_rgba(0,0,0,0.45)] ${canMark && tool !== "hand" ? "cursor-crosshair touch-none" : ""}`}
                  style={{ aspectRatio: `${w} / ${h}` }}
                >
                  {imgSrc
                    // eslint-disable-next-line @next/next/no-img-element
                    ? <img src={imgSrc} alt={captureLabel(capture, captures.indexOf(capture))} draggable={false} onLoad={e => setNatural({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })} className="pointer-events-none block h-full w-full" />
                    : <div className="flex h-64 items-center justify-center text-sm text-foreground/50"><LoaderCircle className="mr-2 h-4 w-4 animate-spin" /> Carregando captura…</div>}

                  <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden="true">
                    {visibleMarkers.map(m => <MarkerShape key={m.id} m={m} w={w} h={h} active={m.id === activeId} />)}
                    {penDrawing.length > 0 && <MarkerShape m={{ kind: "pen", geometry: { x: 0, y: 0, strokes: penDrawing }, color, comment: "", status: "open" }} w={w} h={h} active />}
                    {draft && <MarkerShape m={{ ...draft, color, comment: "", status: "open" }} w={w} h={h} active />}
                  </svg>

                  {visibleMarkers.map(m => {
                    const [ax, ay] = anchorOf(m);
                    const n = numbered.get(m.id);
                    const done = m.status === "done";
                    const active = m.id === activeId;
                    return (
                      <div key={m.id} className="absolute" style={{ left: `${ax * 100}%`, top: `${ay * 100}%` }}>
                        {m.kind === "text" && m.comment && (
                          <span className="pointer-events-none absolute left-4 top-0 max-w-[260px] -translate-y-1/2 whitespace-pre-wrap rounded-md px-2 py-1 text-[13px] font-semibold text-white shadow-lg" style={{ backgroundColor: done ? "#10b981" : m.color }}>{m.comment}</span>
                        )}
                        <motion.button
                          type="button"
                          onPointerDown={e => e.stopPropagation()}
                          onClick={() => focusMarker(m)}
                          initial={{ scale: 0 }}
                          animate={{ scale: active ? 1.2 : 1 }}
                          transition={{ type: "spring", stiffness: 500, damping: 22 }}
                          aria-label={`Marcação ${n}`}
                          className={`absolute flex h-7 w-7 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full rounded-bl-none border-2 border-white text-xs font-bold text-white shadow-lg ${m.kind === "pin" ? "" : "-translate-y-[130%]"}`}
                          style={{ backgroundColor: done ? "#10b981" : m.color }}
                        >
                          {done ? <Check className="h-3.5 w-3.5" /> : n}
                        </motion.button>
                      </div>
                    );
                  })}
                </div>
                {canMark && <p className="mt-3 text-center text-xs text-foreground/50">{activeTool.hint}. Atalho: {activeTool.shortcut}.</p>}
              </div>
            )}
          </div>

          <AnimatePresence>
            {error && (
              <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 10 }} role="alert" className="absolute bottom-4 left-1/2 z-30 flex -translate-x-1/2 items-center gap-3 rounded-xl border border-red-500/25 bg-surface px-4 py-2.5 text-[13px] text-foreground shadow-xl">
                <span className="h-2 w-2 rounded-full bg-red-500" /> {error}
                <button type="button" onClick={() => setError(null)} aria-label="Fechar aviso" className="text-foreground/50 hover:text-foreground"><X className="h-3.5 w-3.5" /></button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Lista de ajustes */}
        <aside className="flex min-h-0 w-full shrink-0 flex-col border-t border-surface-border bg-surface lg:w-[380px] lg:border-l lg:border-t-0">
          <div className="border-b border-surface-border p-4">
            <div className="flex items-baseline justify-between">
              <h2 className="text-sm font-semibold text-foreground">Pedidos de ajuste</h2>
              <span className="text-xs text-foreground/55">{doneCount} de {visibleMarkers.length} feitos</span>
            </div>
            <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-foreground/[0.07]">
              <motion.div className="h-full rounded-full bg-emerald-500" animate={{ width: visibleMarkers.length ? `${(doneCount / visibleMarkers.length) * 100}%` : "0%" }} transition={{ duration: 0.5 }} />
            </div>
            <div className="mt-4 flex gap-1 rounded-lg bg-foreground/[0.05] p-0.5" role="tablist" aria-label="Filtrar pedidos">
              {([["open", `Abertos ${openCount}`], ["done", `Feitos ${doneCount}`], ["all", "Todos"]] as const).map(([key, label]) => (
                <button key={key} type="button" role="tab" aria-selected={filter === key} onClick={() => setFilter(key)} className={`relative h-8 flex-1 rounded-md text-[13px] transition-colors ${filter === key ? "text-foreground" : "text-foreground/60 hover:text-foreground"}`}>
                  {filter === key && <motion.span layoutId="customize-filter" className="absolute inset-0 rounded-md bg-surface shadow-sm" transition={{ type: "spring", stiffness: 500, damping: 40 }} />}
                  <span className="relative">{label}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="custom-scrollbar min-h-0 flex-1 overflow-y-auto p-3">
            {listed.length === 0 ? (
              <div className="px-4 py-10 text-center">
                <p className="text-sm font-medium text-foreground">{filter === "done" ? "Nada concluído ainda" : visibleMarkers.length ? "Tudo feito por aqui" : "Nenhuma marcação ainda"}</p>
                <p className="mt-1 text-xs leading-relaxed text-foreground/55">{canMark && !visibleMarkers.length ? "Escolha uma ferramenta lá em cima e marque o que quer mudar na página." : filter === "done" ? "Os ajustes concluídos pelo desenvolvedor aparecem aqui." : ""}</p>
              </div>
            ) : (
              <ul className="space-y-2">
                <AnimatePresence initial={false}>
                  {listed.map(m => (
                    <MarkerItem
                      key={m.id}
                      m={m}
                      n={numbered.get(m.id) ?? 0}
                      active={m.id === activeId}
                      canEdit={m.author_id === userId || isAdmin}
                      canResolve={isDeveloper || isAdmin}
                      onFocus={() => focusMarker(m)}
                      onChange={patch => void updateMarker(m.id, patch)}
                      onDelete={() => void deleteMarker(m.id)}
                      onError={setError}
                    />
                  ))}
                </AnimatePresence>
              </ul>
            )}
          </div>

          {capture && (
            <div className="border-t border-surface-border p-4">
              <p className="text-xs leading-relaxed text-foreground/55">O site mudou? Mande a versão nova para marcar em cima dela. As anteriores continuam guardadas.</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <PrintUpload onFiles={uploadPrints} disabled={capturing} />
                {canMark && (
                  <button type="button" disabled={capturing} onClick={() => void requestCapture()} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-surface-border px-3 text-[13px] text-foreground/75 transition-colors hover:text-foreground disabled:opacity-50">
                    {capturing ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />} Nova captura
                  </button>
                )}
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}

/* ---------- Envio de prints ---------- */

function captureLabel(c: Capture, i: number) {
  return c.page_url.startsWith("print:") ? c.page_url.slice(6) : `Página inteira ${i + 1}`;
}

function PrintUpload({ onFiles, primary = false, disabled = false }: { onFiles: (files: FileList | null) => void; primary?: boolean; disabled?: boolean }) {
  return (
    <label className={`inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg px-3 text-[13px] transition-colors ${primary ? "h-10 bg-accent px-4 text-sm font-medium text-white hover:opacity-90" : "border border-surface-border text-foreground/75 hover:text-foreground"} ${disabled ? "pointer-events-none opacity-50" : ""}`}>
      <Upload className="h-3.5 w-3.5" /> Enviar prints
      <input type="file" multiple accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={e => { onFiles(e.target.files); e.target.value = ""; }} />
    </label>
  );
}

/* ---------- Item da lista ---------- */

function MarkerItem({ m, n, active, canEdit, canResolve, onFocus, onChange, onDelete, onError }: {
  m: Marker; n: number; active: boolean; canEdit: boolean; canResolve: boolean;
  onFocus: () => void; onChange: (patch: Partial<Pick<Marker, "comment" | "status" | "attachments">>) => void; onDelete: () => void; onError: (msg: string) => void;
}) {
  const [text, setText] = useState(m.comment);
  const [uploading, setUploading] = useState(false);
  const [links, setLinks] = useState<Record<string, string>>({});
  const textRef = useRef<HTMLTextAreaElement>(null);
  const done = m.status === "done";
  const kindLabel = TOOLS.find(t => t.key === m.kind)?.label ?? "Marcação";

  useEffect(() => { if (active && canEdit && !m.comment) textRef.current?.focus(); }, [active, canEdit, m.comment]);

  useEffect(() => {
    let alive = true;
    const paths = m.attachments.map(a => a.path);
    if (!paths.length) return;
    void supabase.storage.from(BUCKET).createSignedUrls(paths, 60 * 60).then(({ data }) => {
      if (!alive || !data) return;
      setLinks(Object.fromEntries(data.filter(d => d.signedUrl && d.path).map(d => [d.path as string, d.signedUrl as string])));
    });
    return () => { alive = false; };
  }, [m.attachments]);

  const upload = async (files: FileList | null) => {
    if (!files?.length || m.id.startsWith("temp-")) return;
    const room = 6 - m.attachments.length;
    const picked = Array.from(files).slice(0, room);
    if (!picked.length) { onError("Cada marcação aceita até 6 anexos."); return; }
    setUploading(true);
    const added: Attachment[] = [];
    for (const file of picked) {
      if (file.size > 10 * 1024 * 1024) { onError(`${file.name} passa de 10 MB.`); continue; }
      const ext = file.name.split(".").pop()?.toLowerCase().replace(/[^a-z0-9]/g, "") || "bin";
      const path = `${m.project_id}/attachments/${m.id}/${crypto.randomUUID()}.${ext}`;
      const { error } = await supabase.storage.from(BUCKET).upload(path, file, { contentType: file.type, upsert: false });
      if (error) { onError(`Não deu para enviar ${file.name}. Use imagem ou PDF.`); continue; }
      added.push({ path, name: file.name.slice(0, 120), type: file.type });
    }
    if (added.length) onChange({ attachments: [...m.attachments, ...added] });
    setUploading(false);
  };

  return (
    <motion.li layout initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, height: 0, marginTop: 0 }} transition={{ duration: 0.2 }}
      onClick={onFocus}
      className={`group cursor-pointer rounded-xl border p-3 transition-[border-color,background-color,box-shadow] ${active ? "border-accent/50 bg-accent/[0.04] shadow-[0_0_0_3px_color-mix(in_srgb,var(--accent)_12%,transparent)]" : "border-surface-border hover:border-foreground/20"}`}
    >
      <div className="flex items-center gap-2.5">
        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white" style={{ backgroundColor: done ? "#10b981" : m.color }}>{done ? <Check className="h-3 w-3" /> : n}</span>
        <span className="text-xs text-foreground/55">{kindLabel} · {new Date(m.created_at).toLocaleDateString("pt-BR", { day: "2-digit", month: "short" })}</span>
        <div className="ml-auto flex items-center gap-1">
          {canResolve && (
            <button type="button" onClick={e => { e.stopPropagation(); onChange({ status: done ? "open" : "done" }); }} className={`inline-flex h-7 items-center gap-1 rounded-md px-2 text-xs font-medium transition-colors ${done ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" : "border border-surface-border text-foreground/70 hover:border-emerald-500/40 hover:text-emerald-600"}`}>
              <Check className="h-3 w-3" /> {done ? "Feito" : "Marcar feito"}
            </button>
          )}
          {!canResolve && done && <span className="inline-flex h-7 items-center gap-1 rounded-md bg-emerald-500/10 px-2 text-xs font-medium text-emerald-600 dark:text-emerald-400"><Check className="h-3 w-3" /> Feito</span>}
          {canEdit && (
            <button type="button" onClick={e => { e.stopPropagation(); onDelete(); }} aria-label={`Apagar marcação ${n}`} className="flex h-7 w-7 items-center justify-center rounded-md text-foreground/40 opacity-0 transition-opacity hover:bg-red-500/10 hover:text-red-500 focus-visible:opacity-100 group-hover:opacity-100"><Trash2 className="h-3.5 w-3.5" /></button>
          )}
        </div>
      </div>

      {canEdit ? (
        <textarea
          ref={textRef}
          value={text}
          onClick={e => e.stopPropagation()}
          onChange={e => setText(e.target.value.slice(0, 2000))}
          onBlur={() => { if (text !== m.comment) onChange({ comment: text }); }}
          rows={text.length > 80 ? 3 : 2}
          placeholder={m.kind === "text" ? "Escreva o texto que vai aparecer na página…" : "O que deve mudar aqui? Ex.: trocar a foto pela da nossa loja"}
          className="mt-2.5 w-full resize-none rounded-lg border border-transparent bg-foreground/[0.04] px-3 py-2 text-[13px] leading-relaxed text-foreground placeholder:text-foreground/40 focus:border-accent/40 focus:bg-transparent focus:outline-none"
        />
      ) : (
        <p className={`mt-2.5 whitespace-pre-wrap text-[13px] leading-relaxed ${m.comment ? "text-foreground/85" : "italic text-foreground/45"}`}>{m.comment || "Sem descrição"}</p>
      )}

      {(m.attachments.length > 0 || canEdit) && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5" onClick={e => e.stopPropagation()}>
          {m.attachments.map(a => (
            <a key={a.path} href={links[a.path]} target="_blank" rel="noopener noreferrer" className="inline-flex max-w-[160px] items-center gap-1.5 rounded-md border border-surface-border px-2 py-1 text-[11px] text-foreground/70 hover:text-foreground">
              {a.type.startsWith("image/") && links[a.path]
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={links[a.path]} alt="" className="h-4 w-4 rounded object-cover" />
                : <FileText className="h-3.5 w-3.5 shrink-0" />}
              <span className="truncate">{a.name}</span>
            </a>
          ))}
          {canEdit && m.attachments.length < 6 && (
            <label className={`inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-[11px] text-foreground/55 transition-colors hover:bg-foreground/[0.05] hover:text-foreground ${m.id.startsWith("temp-") ? "pointer-events-none opacity-40" : ""}`}>
              {uploading ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <Paperclip className="h-3.5 w-3.5" />} Anexar logo, foto ou referência
              <input type="file" multiple accept="image/png,image/jpeg,image/webp,application/pdf" className="sr-only" onChange={e => { void upload(e.target.files); e.target.value = ""; }} />
            </label>
          )}
        </div>
      )}
    </motion.li>
  );
}
