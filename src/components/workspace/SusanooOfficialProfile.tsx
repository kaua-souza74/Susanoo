"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowUpRight, BadgeCheck, LayoutTemplate, MessageSquareText, ShieldCheck, WandSparkles } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { ProgressiveImage } from "@/components/ui/progressive-image";
import { loadApprovedTemplates } from "@/lib/commerce/catalog-contract.mjs";
import { SUPPORT_DISPLAY_NAME } from "@/lib/branding/support-avatar";

type OfficialTemplate = { id: string; name: string; price: number | null; cover_url: string | null; tags: string[] };

const brl = (value: number | null) => value === null || value === undefined ? "Sob consulta" : Number(value).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export default function SusanooOfficialProfile() {
  const router = useRouter();
  const [avatar, setAvatar] = useState<string | null>(null);
  const [templates, setTemplates] = useState<OfficialTemplate[] | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/branding/support-avatar").then((r) => r.json()).then((d) => { if (active) setAvatar(typeof d?.url === "string" ? d.url : null); }).catch(() => {});
    loadApprovedTemplates(supabase).then(({ data }) => {
      if (!active) return;
      // Mesma regra do filtro "Por Susanoo" do marketplace.
      const rows = (data ?? []) as unknown as Record<string, unknown>[];
      setTemplates(rows
        .filter((t) => t.is_official === true || t.created_by_susanoo === true || !t.dev_id)
        .map((t) => ({
          id: String(t.id),
          name: String(t.name ?? "Template"),
          price: typeof t.price === "number" ? t.price : t.price ? Number(t.price) : null,
          cover_url: Array.isArray(t.cover_images) && typeof t.cover_images[0] === "string" ? t.cover_images[0] : null,
          tags: Array.isArray(t.tags) ? (t.tags as unknown[]).filter((x): x is string => typeof x === "string").slice(0, 3) : [],
        })));
    });
    return () => { active = false; };
  }, []);

  return (
    <div className="custom-scrollbar w-full flex-1 overflow-y-auto bg-background pb-24 text-foreground">
      <div className="relative h-44 overflow-hidden border-b border-surface-border bg-[#09070f] sm:h-56">
        <div className="absolute -right-10 -top-20 h-72 w-72 rounded-full bg-accent/30 blur-3xl" />
        <div className="absolute inset-0 opacity-20 [background-image:radial-gradient(circle_at_center,rgba(255,255,255,0.5)_1px,transparent_1px)] [background-size:20px_20px]" />
        <div className="absolute inset-0 bg-gradient-to-t from-background/80 to-transparent" />
        <button onClick={() => router.back()} aria-label="Voltar" className="absolute left-4 top-4 flex h-9 w-9 items-center justify-center rounded-lg bg-black/40 text-white backdrop-blur-md hover:bg-black/60 sm:left-8">
          <ArrowLeft className="h-4 w-4" />
        </button>
      </div>

      <div className="mx-auto w-full max-w-5xl px-4 sm:px-8">
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex min-w-0 items-start gap-4">
            <div className="relative -mt-12 flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-full border-4 border-background bg-accent text-white sm:h-28 sm:w-28">
              {avatar ? <ProgressiveImage src={avatar} alt="Logo da Susanoo" className="h-full w-full object-cover" /> : <ShieldCheck className="h-9 w-9" />}
            </div>
            <div className="min-w-0 pt-3">
              <h1 className="flex items-center gap-1.5 text-xl font-semibold tracking-tight">
                Susanoo <BadgeCheck className="h-5 w-5 fill-accent text-background" aria-label="Conta verificada" />
              </h1>
              <p className="text-[13px] text-foreground/60">Conta oficial · {SUPPORT_DISPLAY_NAME}</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2 sm:pt-3">
            <Link href="/chat" className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-surface-border px-4 text-[13px] font-medium text-foreground hover:bg-foreground/5">
              <MessageSquareText className="h-3.5 w-3.5" /> Falar com o suporte
            </Link>
            <Link href="/marketplace" className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-foreground px-4 text-[13px] font-medium text-background">
              <WandSparkles className="h-3.5 w-3.5" /> Site personalizado
            </Link>
          </div>
        </header>

        <p className="mt-6 max-w-2xl text-sm leading-relaxed text-foreground/75">
          Perfil oficial da Susanoo. Aqui estão os templates criados pela nossa equipe. Dúvidas sobre compras, entregas ou projetos personalizados? Fale com o suporte pelo chat.
        </p>

        <section className="mt-10">
          <h2 className="mb-4 flex items-center gap-2 text-[13px] text-foreground/60">
            <LayoutTemplate className="h-4 w-4" /> Templates da Susanoo
            {templates?.length ? <span className="tabular-nums text-foreground/45">{templates.length}</span> : null}
          </h2>
          {templates === null ? (
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{[0, 1, 2].map((i) => <div key={i} className="aspect-[16/10] animate-pulse rounded-2xl bg-foreground/[0.06]" />)}</div>
          ) : templates.length === 0 ? (
            <p className="rounded-xl border border-dashed border-surface-border px-6 py-10 text-center text-[13px] text-foreground/55">Nenhum template oficial publicado ainda.</p>
          ) : (
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {templates.map((t) => (
                <Link key={t.id} href={`/marketplace?productId=${encodeURIComponent(t.id)}`} className="group flex flex-col">
                  <div className="aspect-[16/10] overflow-hidden rounded-2xl border border-surface-border bg-[#09090b] transition-colors group-hover:border-foreground/25">
                    {t.cover_url ? <ProgressiveImage src={t.cover_url} alt={t.name} className="h-full w-full object-contain" /> : null}
                  </div>
                  <div className="mt-3 flex items-center justify-between gap-2">
                    <span className="flex min-w-0 items-center gap-1.5 text-sm font-semibold group-hover:text-accent"><span className="truncate">{t.name}</span><ArrowUpRight className="h-3.5 w-3.5 shrink-0" /></span>
                    <span className="shrink-0 text-xs font-semibold text-foreground/55">{brl(t.price)}</span>
                  </div>
                  {t.tags.length ? <div className="mt-2 flex flex-wrap gap-1.5">{t.tags.map((tag) => <span key={tag} className="rounded-full bg-foreground/[0.06] px-2.5 py-0.5 text-[11px] text-foreground/60">{tag}</span>)}</div> : null}
                </Link>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
