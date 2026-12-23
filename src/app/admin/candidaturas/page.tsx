"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

type Row = { user_id: string; portfolio_url: string; project1_url: string; project2_url: string; specialty: string; whatsapp: string; status: string; feedback: string | null; created_at: string };
const LABEL: Record<string, string> = { pending: "Em análise", approved: "Aprovada", rejected: "Recusada" };

export default function AdminCandidaturasPage() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    supabase.from("developer_applications").select("*").order("created_at", { ascending: false }).then(({ data, error: loadError }) => {
      if (loadError) setError("Não foi possível carregar as candidaturas."); else setRows((data as Row[]) ?? []);
    });
  }, []);

  const decide = async (row: Row, status: "approved" | "rejected") => {
    setError(null);
    const res = await fetch(`/api/admin/applications/${row.user_id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status, feedback: reasons[row.user_id] }) });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) { setError(json.error || "Não foi possível salvar."); return; }
    setRows((list) => (list ?? []).map((item) => (item.user_id === row.user_id ? { ...item, status, feedback: reasons[row.user_id] ?? null } : item)));
  };

  return (
    <div className="mx-auto max-w-4xl p-6">
      <h1 className="text-2xl font-semibold">Candidaturas de desenvolvedores</h1>
      <p className="mt-1 text-sm text-foreground/60">Olhe o portfólio e os 2 projetos antes de aprovar. Para recusar, escreva o motivo: a pessoa recebe e pode tentar de novo.</p>
      {error ? <p role="alert" className="mt-4 text-sm text-red-400">{error}</p> : null}
      {rows === null ? <p className="mt-8 text-sm text-foreground/50">Carregando…</p> : rows.length === 0 ? <p className="mt-8 text-sm text-foreground/50">Nenhuma candidatura ainda.</p> : (
        <ul className="mt-6 space-y-3">
          {rows.map((row) => (
            <li key={row.user_id} className="rounded-xl border border-surface-border p-4 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-medium">{row.specialty}</p>
                <span className="text-xs text-foreground/55">{LABEL[row.status]} · {new Date(row.created_at).toLocaleDateString("pt-BR")}</span>
              </div>
              <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
                {[["Portfólio", row.portfolio_url], ["Projeto 1", row.project1_url], ["Projeto 2", row.project2_url]].map(([label, url]) => (
                  <a key={label} href={url} target="_blank" rel="noopener noreferrer nofollow" className="text-accent underline underline-offset-2">{label}</a>
                ))}
                <a href={`https://wa.me/55${row.whatsapp.replace(/^55/, "")}`} target="_blank" rel="noopener noreferrer" className="text-accent underline underline-offset-2">WhatsApp</a>
              </div>
              {row.status === "pending" ? (
                <div className="mt-3 flex flex-wrap gap-2">
                  <input value={reasons[row.user_id] ?? ""} onChange={(event) => setReasons((r) => ({ ...r, [row.user_id]: event.target.value }))} placeholder="Motivo (para recusar)" className="field-input h-9 min-w-56 flex-1" />
                  <button type="button" onClick={() => void decide(row, "approved")} className="h-9 rounded-lg bg-accent px-3 text-white">Aprovar</button>
                  <button type="button" onClick={() => void decide(row, "rejected")} className="h-9 rounded-lg px-3 ring-1 ring-surface-border">Recusar</button>
                </div>
              ) : row.feedback ? <p className="mt-2 text-xs text-foreground/55">Motivo: {row.feedback}</p> : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
