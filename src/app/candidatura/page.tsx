"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { CheckCircle2, Loader2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { SiteNavbar } from "@/components/SiteNavbar";

type Application = { portfolio_url: string; project1_url: string; project2_url: string; specialty: string; whatsapp: string; status?: string; feedback?: string | null };
const EMPTY: Application = { portfolio_url: "", project1_url: "", project2_url: "", specialty: "", whatsapp: "" };
const STATUS_TEXT: Record<string, string> = {
  pending: "Recebemos sua candidatura. A equipe responde em até 5 dias úteis.",
  approved: "Candidatura aprovada. Seu perfil já pode receber projetos.",
  rejected: "Sua candidatura não foi aprovada desta vez. Você pode ajustar e enviar de novo.",
};

const asUrl = (value: string) => (value.trim() && !/^https?:\/\//i.test(value.trim()) ? `https://${value.trim()}` : value.trim());

export default function CandidaturaPage() {
  const [userId, setUserId] = useState<string | null | undefined>(undefined);
  const [form, setForm] = useState<Application>(EMPTY);
  const [status, setStatus] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!active) return;
      setUserId(user?.id ?? null);
      if (!user) return;
      const { data } = await supabase.from("developer_applications").select("*").eq("user_id", user.id).maybeSingle();
      if (active && data) { setForm({ ...EMPTY, ...data }); setStatus(data.status); setFeedback(data.feedback); }
    })();
    return () => { active = false; };
  }, []);

  const set = (key: keyof Application) => (event: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [key]: event.target.value }));

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!userId) return;
    const payload = {
      portfolio_url: asUrl(form.portfolio_url),
      project1_url: asUrl(form.project1_url),
      project2_url: asUrl(form.project2_url),
      specialty: form.specialty.trim(),
      whatsapp: form.whatsapp.replace(/\D/g, ""),
      status: "pending",
    };
    if (payload.whatsapp.length < 10 || payload.whatsapp.length > 13) { setError("Digite o WhatsApp com DDD, só números."); return; }
    if (payload.specialty.length < 2) { setError("Conte sua especialidade."); return; }
    setSending(true); setError(null);
    const result = status
      ? await supabase.from("developer_applications").update(payload).eq("user_id", userId)
      : await supabase.from("developer_applications").insert({ ...payload, user_id: userId });
    setSending(false);
    if (result.error) { setError("Não foi possível enviar. Confira se os links começam com https://."); return; }
    setStatus("pending"); setFeedback(null);
  };

  return (
    <main className="min-h-screen bg-background text-foreground">
      <SiteNavbar always />
      <div className="mx-auto max-w-xl px-5 pb-20 pt-32">
        <h1 className="font-display text-4xl font-bold tracking-tight">Candidatura de desenvolvedor</h1>
        <p className="mt-3 text-foreground/65">Antes de liberar seu perfil, a equipe olha seu trabalho. São 5 campos.</p>

        {userId === undefined ? <Loader2 className="mt-10 h-5 w-5 animate-spin text-foreground/50" /> : userId === null ? (
          <div className="mt-10 rounded-2xl border border-surface-border p-6">
            <p className="text-sm">Crie sua conta de desenvolvedor ou entre para enviar a candidatura.</p>
            <div className="mt-4 flex gap-2">
              <Link href="/register?role=developer" className="h-10 rounded-full bg-foreground px-5 text-sm font-semibold leading-10 text-background">Criar conta</Link>
              <Link href="/login?next=/candidatura" className="h-10 rounded-full px-5 text-sm leading-10 ring-1 ring-surface-border">Entrar</Link>
            </div>
          </div>
        ) : (
          <>
            {status ? (
              <div role="status" className={`mt-8 flex gap-3 rounded-2xl border p-4 text-sm ${status === "rejected" ? "border-red-500/30" : "border-accent/30"}`}>
                <CheckCircle2 className="h-5 w-5 shrink-0 text-accent" aria-hidden="true" />
                <div>{STATUS_TEXT[status]}{feedback ? <p className="mt-1 text-foreground/65">Motivo: {feedback}</p> : null}</div>
              </div>
            ) : null}
            {status !== "approved" ? (
              <form onSubmit={submit} className="mt-8 space-y-4">
                {([
                  ["portfolio_url", "Portfólio ou GitHub", "https://github.com/seu-usuario"],
                  ["project1_url", "Projeto publicado 1", "https://..."],
                  ["project2_url", "Projeto publicado 2", "https://..."],
                  ["specialty", "Especialidade", "Ex.: sites para restaurantes, Next.js, lojas"],
                  ["whatsapp", "WhatsApp com DDD", "11999998888"],
                ] as const).map(([key, label, placeholder]) => (
                  <label key={key} className="block text-sm font-medium">
                    {label}
                    <input required value={form[key]} onChange={set(key)} placeholder={placeholder} inputMode={key === "whatsapp" ? "numeric" : key === "specialty" ? "text" : "url"} maxLength={key === "specialty" ? 120 : 300} className="field-input mt-1.5 w-full" />
                  </label>
                ))}
                {error ? <p role="alert" className="text-sm text-red-400">{error}</p> : null}
                <button type="submit" disabled={sending || status === "pending"} className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-accent font-semibold text-white transition-transform active:scale-[0.98] disabled:opacity-60">
                  {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                  {status === "pending" ? "Em análise" : status === "rejected" ? "Enviar de novo" : "Enviar candidatura"}
                </button>
              </form>
            ) : null}
          </>
        )}
      </div>
    </main>
  );
}
