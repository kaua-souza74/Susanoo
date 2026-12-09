"use client";

import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Eye, ExternalLink, Loader2, Search, ShoppingBag, Trash2, X } from "lucide-react";

type Template = {
  id: string; name: string; description: string | null; category: string; demo_url: string | null; price: number;
  cover_images: string[] | null; tags: string[] | null; views: number | null; sales_count: number | null; created_at: string;
  developer: { name: string | null; email: string | null } | null;
};

const REASONS = [
  "Conteúdo impróprio ou ofensivo",
  "Uso de marca, imagem ou texto de terceiros sem autorização",
  "Imagens ou descrição não correspondem ao site entregue",
  "Link de demonstração quebrado ou suspeito",
  "Conteúdo duplicado de outro anúncio",
];

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const fold = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export default function AdminMarketplaceView() {
  const [templates, setTemplates] = useState<Template[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [category, setCategory] = useState("Todas");
  const [viewing, setViewing] = useState<Template | null>(null);
  const [removing, setRemoving] = useState<Template | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/admin/marketplace/published")
      .then(async (r) => { const j = await r.json(); if (!r.ok) throw new Error(j.error); return j.templates as Template[]; })
      .then((t) => { if (active) setTemplates(t); })
      .catch((e) => { if (active) setError(e instanceof Error ? e.message : "Não foi possível carregar o Marketplace."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const categories = useMemo(() => ["Todas", ...[...new Set(templates.map((t) => t.category))].sort()], [templates]);
  const list = templates.filter((t) =>
    (category === "Todas" || t.category === category) &&
    (!q || fold(`${t.name} ${t.developer?.name ?? ""} ${t.developer?.email ?? ""} ${(t.tags ?? []).join(" ")}`).includes(fold(q))));

  const onRemoved = (id: string, notified: boolean) => {
    setTemplates((ts) => ts.filter((t) => t.id !== id));
    setRemoving(null); setViewing(null);
    setToast(notified ? "Site removido. O desenvolvedor foi avisado." : "Site removido, mas não foi possível notificar o desenvolvedor.");
    setTimeout(() => setToast(null), 4000);
  };

  return (
    <div className="custom-scrollbar flex-1 overflow-y-auto bg-background text-foreground">
      <div className="mx-auto w-full max-w-7xl px-4 pb-24 pt-8 sm:px-8">
        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
          <div>
            <h1 className="text-3xl font-semibold tracking-[-0.03em]">Marketplace</h1>
            <p className="mt-1 max-w-xl text-sm text-foreground/60">Veja o Marketplace como os clientes veem. Se algum anúncio violar as regras, remova e explique o motivo: o desenvolvedor recebe uma notificação e um aviso no painel.</p>
          </div>
          <div className="flex items-center gap-2 text-sm text-foreground/60"><ShoppingBag className="h-4 w-4" /> {loading ? "…" : `${templates.length} sites publicados`}</div>
        </div>

        <div className="mt-6 flex flex-col gap-3 sm:flex-row">
          <label className="flex h-10 flex-1 items-center gap-2 rounded-lg border border-surface-border bg-surface px-3 focus-within:border-accent">
            <Search className="h-4 w-4 text-foreground/45" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por site, desenvolvedor ou tecnologia" className="h-full flex-1 bg-transparent text-sm outline-none placeholder:text-foreground/40" />
          </label>
          <div className="flex gap-1.5 overflow-x-auto">
            {categories.map((c) => (
              <button key={c} type="button" onClick={() => setCategory(c)} className={`h-10 shrink-0 rounded-lg border px-3 text-[13px] transition-colors ${category === c ? "border-foreground/30 bg-foreground/[0.07] font-medium" : "border-surface-border text-foreground/65 hover:text-foreground"}`}>{c}</button>
            ))}
          </div>
        </div>

        {error && <p role="alert" className="mt-6 rounded-xl border border-red-500/25 bg-red-500/5 p-4 text-sm text-red-500">{error}</p>}

        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {loading && Array.from({ length: 6 }, (_, i) => <div key={i} className="h-72 animate-pulse rounded-2xl border border-surface-border bg-surface" />)}
          {!loading && list.map((t) => (
            <article key={t.id} className="group overflow-hidden rounded-2xl border border-surface-border bg-surface">
              <button type="button" onClick={() => setViewing(t)} className="relative block aspect-[16/10] w-full overflow-hidden bg-foreground/[0.04]">
                {t.cover_images?.[0] ? <img src={t.cover_images[0]} alt="" className="h-full w-full object-cover object-top transition-transform duration-500 group-hover:scale-[1.03]" /> : <span className="flex h-full items-center justify-center text-xs text-foreground/40">Sem imagem</span>}
                <span className="absolute left-3 top-3 rounded-md bg-background/85 px-2 py-0.5 text-xs">{t.category}</span>
              </button>
              <div className="p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="truncate font-medium">{t.name}</h2>
                    <p className="truncate text-xs text-foreground/55">por {t.developer?.name || t.developer?.email || "Desenvolvedor"}</p>
                  </div>
                  <span className="shrink-0 text-sm font-medium tabular-nums">{brl(Number(t.price))}</span>
                </div>
                <div className="mt-3 flex items-center gap-3 text-xs text-foreground/50">
                  <span className="inline-flex items-center gap-1"><Eye className="h-3.5 w-3.5" /> {t.views ?? 0}</span>
                  <span>{t.sales_count ?? 0} vendas</span>
                </div>
                <div className="mt-4 flex gap-2">
                  <button type="button" onClick={() => setViewing(t)} className="h-9 flex-1 rounded-lg border border-surface-border text-[13px] hover:bg-foreground/[0.05]">Ver anúncio</button>
                  <button type="button" onClick={() => setRemoving(t)} aria-label={`Remover ${t.name}`} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-red-500/25 px-3 text-[13px] text-red-500 hover:bg-red-500/10"><Trash2 className="h-3.5 w-3.5" /> Remover</button>
                </div>
              </div>
            </article>
          ))}
          {!loading && !error && list.length === 0 && <p className="col-span-full py-16 text-center text-sm text-foreground/50">{templates.length ? "Nenhum site encontrado com esses filtros." : "Ainda não há sites publicados no Marketplace."}</p>}
        </div>
      </div>

      <AnimatePresence>
        {viewing && <ViewModal t={viewing} onClose={() => setViewing(null)} onRemove={() => setRemoving(viewing)} />}
        {removing && <RemoveModal t={removing} onClose={() => setRemoving(null)} onDone={onRemoved} />}
      </AnimatePresence>
      {toast && <div role="status" className="fixed bottom-6 left-1/2 z-[70] -translate-x-1/2 rounded-lg bg-foreground px-4 py-2.5 text-sm text-background shadow-xl">{toast}</div>}
    </div>
  );
}

function Overlay({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", k); return () => document.removeEventListener("keydown", k);
  }, [onClose]);
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-4" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <motion.div initial={{ y: 12, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 12, opacity: 0 }} transition={{ duration: 0.18 }} role="dialog" aria-modal="true" className="max-h-[90vh] w-full overflow-y-auto rounded-2xl border border-surface-border bg-surface shadow-2xl sm:max-w-2xl">
        {children}
      </motion.div>
    </motion.div>
  );
}

function ViewModal({ t, onClose, onRemove }: { t: Template; onClose: () => void; onRemove: () => void }) {
  const [img, setImg] = useState(0);
  const imgs = t.cover_images ?? [];
  return (
    <Overlay onClose={onClose}>
      <div className="flex items-center justify-between border-b border-surface-border px-5 py-3">
        <span className="text-sm text-foreground/60">Somente visualização</span>
        <button type="button" onClick={onClose} aria-label="Fechar" className="rounded-md p-1.5 hover:bg-foreground/[0.06]"><X className="h-4 w-4" /></button>
      </div>
      {imgs.length > 0 && (
        <div className="bg-foreground/[0.03]">
          <img src={imgs[img]} alt="" className="max-h-[50vh] w-full object-contain" />
          {imgs.length > 1 && <div className="flex gap-1.5 overflow-x-auto p-2">{imgs.map((u, i) => <button key={u + i} type="button" onClick={() => setImg(i)} className={`h-12 w-20 shrink-0 overflow-hidden rounded-md border ${i === img ? "border-accent" : "border-surface-border opacity-60"}`}><img src={u} alt="" className="h-full w-full object-cover object-top" /></button>)}</div>}
        </div>
      )}
      <div className="p-5">
        <div className="flex items-start justify-between gap-4">
          <div><h2 className="text-xl font-semibold">{t.name}</h2><p className="text-sm text-foreground/55">por {t.developer?.name || t.developer?.email || "Desenvolvedor"} · {t.category}</p></div>
          <span className="text-lg font-medium tabular-nums">{brl(Number(t.price))}</span>
        </div>
        {t.description && <p className="mt-4 whitespace-pre-line text-sm leading-relaxed text-foreground/75">{t.description}</p>}
        {!!t.tags?.length && <div className="mt-4 flex flex-wrap gap-1.5">{t.tags.map((g) => <span key={g} className="rounded-md bg-foreground/[0.06] px-2 py-0.5 text-xs">{g}</span>)}</div>}
        <div className="mt-6 flex flex-wrap justify-between gap-2">
          {t.demo_url ? <a href={t.demo_url} target="_blank" rel="noopener noreferrer" className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-surface-border px-3 text-[13px] hover:bg-foreground/[0.05]"><ExternalLink className="h-3.5 w-3.5" /> Abrir demonstração</a> : <span className="text-xs text-foreground/45">Sem link de demonstração</span>}
          <button type="button" onClick={onRemove} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-red-500/25 px-3 text-[13px] text-red-500 hover:bg-red-500/10"><Trash2 className="h-3.5 w-3.5" /> Remover do Marketplace</button>
        </div>
      </div>
    </Overlay>
  );
}

function RemoveModal({ t, onClose, onDone }: { t: Template; onClose: () => void; onDone: (id: string, notified: boolean) => void }) {
  const [preset, setPreset] = useState<string | null>(null);
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const reason = [preset, details.trim()].filter(Boolean).join(". ");
  const valid = reason.length >= 10;

  const submit = async () => {
    setBusy(true); setErr(null);
    try {
      const r = await fetch(`/api/admin/marketplace/templates/${t.id}/remove`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reason }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "Não foi possível remover.");
      onDone(t.id, Boolean(j.notified));
    } catch (e) { setErr(e instanceof Error ? e.message : "Não foi possível remover."); setBusy(false); }
  };

  return (
    <Overlay onClose={busy ? () => {} : onClose}>
      <div className="p-6">
        <h2 className="text-lg font-semibold">Remover &ldquo;{t.name}&rdquo; do Marketplace</h2>
        <p className="mt-1 text-sm text-foreground/60">O anúncio sai do Marketplace na hora. {t.developer?.name || "O desenvolvedor"} vai receber uma notificação e um aviso no painel com o motivo abaixo. Quem já comprou não perde o acesso.</p>

        <p className="mt-5 text-[13px] font-medium text-foreground/80">Motivo</p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {REASONS.map((r) => (
            <button key={r} type="button" onClick={() => setPreset(preset === r ? null : r)} className={`rounded-lg border px-2.5 py-1.5 text-left text-xs transition-colors ${preset === r ? "border-red-500/50 bg-red-500/10 text-foreground" : "border-surface-border text-foreground/70 hover:border-foreground/25"}`}>{r}</button>
          ))}
        </div>
        <label className="mt-4 block text-[13px] font-medium text-foreground/80" htmlFor="remove-details">Explique para o desenvolvedor {preset ? "(opcional)" : ""}</label>
        <textarea id="remove-details" value={details} onChange={(e) => setDetails(e.target.value.slice(0, 900))} rows={4} placeholder="Ex.: a página inicial usa o logotipo de outra empresa. Troque a imagem e envie o site de novo para análise." className="mt-1.5 w-full resize-none rounded-lg border border-surface-border bg-background p-3 text-sm outline-none focus:border-accent" />
        <p className="mt-1 text-xs text-foreground/45">Seja claro e diga o que ele precisa corrigir para publicar de novo.</p>

        {err && <p role="alert" className="mt-3 text-sm text-red-500">{err}</p>}
        <div className="mt-6 flex justify-end gap-2">
          <button type="button" onClick={onClose} disabled={busy} className="h-9 rounded-lg border border-surface-border px-4 text-[13px] hover:bg-foreground/[0.05]">Cancelar</button>
          <button type="button" onClick={submit} disabled={!valid || busy} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-red-600 px-4 text-[13px] font-medium text-white hover:bg-red-700 disabled:opacity-40">
            {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Remover e avisar
          </button>
        </div>
      </div>
    </Overlay>
  );
}
