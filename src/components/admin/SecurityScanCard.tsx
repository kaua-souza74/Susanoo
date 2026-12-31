"use client";

import { AlertTriangle, CircleHelp, Loader2, RefreshCw, ShieldAlert, ShieldCheck } from "lucide-react";
import type { SecurityScan } from "@/lib/security-scan/scan-server";

const STATES = {
  passed: { Icon: ShieldCheck, title: "Nenhuma falha comum encontrada", tone: "text-emerald-500", box: "border-emerald-500/25 bg-emerald-500/5" },
  attention: { Icon: AlertTriangle, title: "Tem pontos de atenção", tone: "text-amber-500", box: "border-amber-500/25 bg-amber-500/5" },
  blocked: { Icon: ShieldAlert, title: "Problema grave encontrado", tone: "text-red-500", box: "border-red-500/25 bg-red-500/5" },
  incomplete: { Icon: CircleHelp, title: "Não deu para verificar o código", tone: "text-amber-500", box: "border-amber-500/25 bg-amber-500/5" },
  failed: { Icon: CircleHelp, title: "A verificação falhou", tone: "text-amber-500", box: "border-amber-500/25 bg-amber-500/5" },
  running: { Icon: Loader2, title: "Verificando a segurança…", tone: "text-foreground/60", box: "border-surface-border bg-foreground/[0.02]" },
  none: { Icon: CircleHelp, title: "Ainda não verificado", tone: "text-foreground/60", box: "border-surface-border bg-foreground/[0.02]" },
} as const;
const SEVERITY = { critical: ["Grave", "bg-red-500/10 text-red-500"], warning: ["Atenção", "bg-amber-500/10 text-amber-600 dark:text-amber-400"], info: ["Melhoria", "bg-foreground/[0.06] text-foreground/65"] } as const;

export function scanState(scan: SecurityScan | null): keyof typeof STATES {
  if (!scan) return "none";
  return scan.status === "done" ? (scan.verdict as "passed" | "attention" | "blocked" | "incomplete") : scan.status;
}

export function SecurityScanCard({ scan, busy, disabled, onScan }: { scan: SecurityScan | null; busy: boolean; disabled: boolean; onScan: () => void }) {
  const state = busy ? "running" : scanState(scan);
  const { Icon, title, tone, box } = STATES[state];
  const findings = busy ? [] : scan?.findings ?? [];
  const notes = busy ? [] : scan?.notes ?? [];
  return (
    <section aria-label="Verificação de segurança" className={`mt-4 rounded-xl border p-4 ${box}`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p role="status" className="flex items-center gap-2 text-sm font-medium"><Icon className={`h-4 w-4 shrink-0 ${tone} ${state === "running" ? "animate-spin" : ""}`} aria-hidden="true" /> {title}</p>
        {state !== "running" && (
          <button type="button" onClick={onScan} disabled={disabled} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-surface-border bg-surface px-2.5 text-xs hover:bg-foreground/[0.05] disabled:opacity-50">
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" /> {scan ? "Verificar de novo" : "Verificar agora"}
          </button>
        )}
      </div>
      {findings.length > 0 && (
        <ul className="mt-3 space-y-2">
          {findings.map((finding, index) => (
            <li key={`${finding.rule}-${index}`} className="flex items-start gap-2.5 text-[13px]">
              <span className={`mt-px w-16 shrink-0 rounded-md px-1.5 py-0.5 text-center text-[11px] font-medium ${SEVERITY[finding.severity][1]}`}>{SEVERITY[finding.severity][0]}</span>
              <span className="min-w-0">
                {finding.title}
                {finding.where && <code className="ml-1.5 break-all text-xs text-foreground/60">{finding.where}</code>}
                {finding.detail && <span className="block text-xs text-foreground/60">{finding.detail}</span>}
              </span>
            </li>
          ))}
        </ul>
      )}
      {notes.length > 0 && <ul className="mt-3 list-disc space-y-1 pl-4 text-xs text-foreground/60">{notes.map((note) => <li key={note}>{note}</li>)}</ul>}
    </section>
  );
}
