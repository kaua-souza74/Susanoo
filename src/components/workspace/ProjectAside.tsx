"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { MessageSquareText, ShieldCheck } from "lucide-react";
import { SUPPORT_DISPLAY_NAME } from "@/lib/branding/support-avatar";
import { projectStage } from "@/lib/project-stage";

export const PROCESS_STAGES = [
  { label: "Briefing", what: "Alinhamos objetivo, público, textos e referências do seu site.", you: "Envie logo, textos e sites que você gosta pelo chat." },
  { label: "Design", what: "Montamos o visual das páginas com a sua identidade.", you: "Aprove o layout ou peça ajustes." },
  { label: "Desenvolvimento", what: "O site é construído, responsivo e otimizado.", you: "Acompanhe as tarefas por aqui." },
  { label: "Revisão", what: "Você testa tudo e lista o que quer mudar.", you: "Revise e envie os ajustes finais." },
  { label: "Publicação", what: "Colocamos o site no ar no seu domínio.", you: "Confirme o domínio e pronto." },
] as const;

/** Etapa do projeto pela regra única (ver lib/project-stage). PROCESS_STAGES.length = no ar. */
export function stageIndexFor(project: { deploy_url?: string | null; manual_progress?: number | null; status?: string | null } | null, hasTasks: boolean, pct: number): number {
  return projectStage(project, hasTasks, pct);
}

export function formatBRL(value: unknown) {
  const n = typeof value === "string" ? Number(value.replace(",", ".")) : Number(value);
  if (!Number.isFinite(n) || n <= 0) return null;
  return n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

export function formatDate(value?: string | null, long = false) {
  if (!value) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString("pt-BR", long ? { day: "numeric", month: "long", year: "numeric" } : { day: "numeric", month: "short" }).replace(".", "");
}

export function SupportCard({ compact = false }: { compact?: boolean }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    fetch("/api/branding/support-avatar", { cache: "no-store" })
      .then(res => res.json())
      .then(data => { if (active) setUrl(data?.url ?? null); })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  return (
    <div className="rounded-xl border border-surface-border p-4">
      <div className="flex items-center gap-3">
        <span className="relative flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-accent text-white">
          {url
            // eslint-disable-next-line @next/next/no-img-element
            ? <img src={url} alt="" className="h-full w-full object-cover" />
            : <ShieldCheck className="h-4 w-4" />}
        </span>
        <div className="min-w-0">
          <p className="text-sm font-medium">{SUPPORT_DISPLAY_NAME}</p>
          <p className="text-xs text-foreground/60">Dúvidas, ajustes e arquivos</p>
        </div>
      </div>
      {!compact && <p className="mt-3 text-[13px] leading-relaxed text-foreground/70">Tudo sobre o seu projeto passa pelo chat: envio de materiais, aprovações e pedidos de alteração.</p>}
      <Link href="/chat" className="mt-3 flex h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-foreground text-[13px] font-medium text-background transition-opacity hover:opacity-90">
        <MessageSquareText className="h-3.5 w-3.5" /> Abrir conversa
      </Link>
    </div>
  );
}
