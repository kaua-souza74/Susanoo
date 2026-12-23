"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Loader2, Star, X } from "lucide-react";
import { supabase } from "@/lib/supabase";

type Project = { id: string; name: string; description?: string | null; developer_id?: string | null };

/** "Origem: marketplace_template:<id>." na descrição do projeto aponta o modelo comprado. */
export function templateIdOf(project: Project) {
  return /marketplace_template:([0-9a-f-]{36})/i.exec(project.description ?? "")?.[1] ?? null;
}

function Stars({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <fieldset className="mt-4">
      <legend className="text-sm font-medium">{label}</legend>
      <div className="mt-1.5 flex gap-1">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" onClick={() => onChange(n)} aria-label={`${n} de 5`} aria-pressed={value === n} className="rounded p-0.5 transition-transform active:scale-90">
            <Star className={`h-6 w-6 ${n <= value ? "fill-amber-400 text-amber-400" : "text-foreground/25"}`} />
          </button>
        ))}
      </div>
    </fieldset>
  );
}

/**
 * Avaliação depois da compra: o site entregue (nota pública, conta para o desenvolvedor e o selo),
 * o atendimento no chat e o suporte da Susanoo (só a equipe vê), e se recomendaria.
 */
export function ProjectFeedbackDialog({ project, open, onClose, onSent }: { project: Project; open: boolean; onClose: () => void; onSent: () => void }) {
  const [site, setSite] = useState(0);
  const [chat, setChat] = useState(0);
  const [support, setSupport] = useState(0);
  const [recommend, setRecommend] = useState<boolean | null>(null);
  const [comment, setComment] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const submit = async () => {
    if (!site) { setError("Dê uma nota para o site."); return; }
    setSending(true); setError(null);
    const templateId = templateIdOf(project);
    const review = templateId
      ? { template_id: templateId, rating: site, comment: comment.trim() || null }
      : project.developer_id
        ? { developer_id: project.developer_id, rating: site, comment: comment.trim() || null }
        : { project_id: project.id, rating: site, comment: comment.trim() || null };
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setSending(false); setError("Sua sessão expirou. Entre de novo."); return; }
    const [reviewResult, feedbackResult] = await Promise.all([
      supabase.from("reviews").insert({ ...review, user_id: user.id }),
      supabase.from("service_feedback").insert({
        user_id: user.id,
        project_id: project.id,
        developer_id: project.developer_id ?? null,
        chat_rating: chat || null,
        support_rating: support || null,
        recommend,
        comment: comment.trim() || null,
      }),
    ]);
    setSending(false);
    if (reviewResult.error && feedbackResult.error) { setError("Não foi possível enviar. Tente de novo."); return; }
    onSent();
  };

  return (
    <AnimatePresence>
      {open ? (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-[200] flex items-end justify-center bg-black/60 p-4 sm:items-center" onClick={onClose}>
          <motion.div role="dialog" aria-modal="true" aria-labelledby="feedback-title" initial={{ opacity: 0, y: 12, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 8 }} transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }} onClick={(event) => event.stopPropagation()} className="max-h-[90svh] w-full max-w-md overflow-y-auto rounded-2xl border border-surface-border bg-surface p-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 id="feedback-title" className="text-lg font-semibold">Como foi o {project.name}?</h2>
                <p className="mt-1 text-[13px] text-foreground/60">Leva menos de um minuto e ajuda outros clientes a escolher.</p>
              </div>
              <button type="button" onClick={onClose} aria-label="Fechar" className="rounded-lg p-1 text-foreground/60 hover:bg-foreground/5"><X className="h-5 w-5" /></button>
            </div>
            <Stars label="O site entregue" value={site} onChange={setSite} />
            <Stars label="O atendimento no chat (respostas, clareza, prazo)" value={chat} onChange={setChat} />
            <Stars label="O suporte da Susanoo (se você falou com a equipe)" value={support} onChange={setSupport} />
            <fieldset className="mt-4">
              <legend className="text-sm font-medium">Recomendaria a Susanoo?</legend>
              <div className="mt-1.5 flex gap-2">
                {([[true, "Sim"], [false, "Não"]] as const).map(([value, label]) => (
                  <button key={label} type="button" aria-pressed={recommend === value} onClick={() => setRecommend(value)} className={`h-9 rounded-lg px-4 text-sm ring-1 transition-colors ${recommend === value ? "bg-foreground text-background ring-foreground" : "ring-surface-border hover:bg-foreground/5"}`}>{label}</button>
                ))}
              </div>
            </fieldset>
            <label className="mt-4 block text-sm font-medium">
              Comentário (opcional)
              <textarea value={comment} onChange={(event) => setComment(event.target.value.slice(0, 2000))} rows={3} className="field-input mt-1.5 w-full resize-none" placeholder="O que deu certo e o que podia ser melhor?" />
            </label>
            <p className="mt-2 text-xs text-foreground/50">A nota do site fica pública no perfil do desenvolvedor. As notas do chat e do suporte só a equipe vê.</p>
            {error ? <p role="alert" className="mt-3 text-sm text-red-400">{error}</p> : null}
            <button type="button" disabled={sending} onClick={() => void submit()} className="mt-5 flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-accent text-sm font-semibold text-white transition-transform active:scale-[0.98] disabled:opacity-60">
              {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : null} Enviar avaliação
            </button>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
