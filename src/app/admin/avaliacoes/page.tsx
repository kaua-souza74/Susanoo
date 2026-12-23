"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

type Row = { id: string; project_id: string | null; chat_rating: number | null; support_rating: number | null; recommend: boolean | null; comment: string | null; created_at: string };

const avg = (values: Array<number | null>) => {
  const list = values.filter((v): v is number => typeof v === "number");
  return list.length ? (list.reduce((a, b) => a + b, 0) / list.length).toFixed(1) : "—";
};

/** Feedback privado depois da compra: atendimento no chat, suporte e recomendação. */
export default function AdminAvaliacoesPage() {
  const [rows, setRows] = useState<Row[] | null>(null);
  useEffect(() => {
    supabase.from("service_feedback").select("*").order("created_at", { ascending: false }).limit(300).then(({ data }) => setRows((data as Row[]) ?? []));
  }, []);
  const recommends = (rows ?? []).filter((r) => r.recommend !== null);
  return (
    <div className="mx-auto max-w-4xl p-6">
      <h1 className="text-2xl font-semibold">Avaliações dos clientes</h1>
      <p className="mt-1 text-sm text-foreground/60">Notas do chat e do suporte, que só a equipe vê. A nota do site aparece no perfil do desenvolvedor.</p>
      {rows ? (
        <>
          <div className="mt-6 grid grid-cols-3 gap-3">
            {[["Atendimento no chat", avg(rows.map((r) => r.chat_rating))], ["Suporte", avg(rows.map((r) => r.support_rating))], ["Recomendariam", recommends.length ? `${Math.round((recommends.filter((r) => r.recommend).length / recommends.length) * 100)}%` : "—"]].map(([label, value]) => (
              <div key={label} className="rounded-xl border border-surface-border p-4"><p className="text-xs text-foreground/55">{label}</p><p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p></div>
            ))}
          </div>
          <ul className="mt-6 divide-y divide-surface-border text-sm">
            {rows.map((r) => (
              <li key={r.id} className="py-3">
                <p className="text-xs text-foreground/55">{new Date(r.created_at).toLocaleDateString("pt-BR")} · chat {r.chat_rating ?? "—"} · suporte {r.support_rating ?? "—"} · {r.recommend === null ? "sem resposta" : r.recommend ? "recomendaria" : "não recomendaria"}</p>
                {r.comment ? <p className="mt-1 whitespace-pre-wrap">{r.comment}</p> : null}
              </li>
            ))}
          </ul>
        </>
      ) : <p className="mt-8 text-sm text-foreground/50">Carregando…</p>}
    </div>
  );
}
