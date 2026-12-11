"use client";

import { useEffect, useState } from "react";
import { LayoutTemplate } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { ProgressiveImage } from "@/components/ui/progressive-image";
import { ProductQuickView, type QuickViewTarget } from "@/components/marketplace/ProductQuickView";

type Site = { id: string; name: string; cover: string | null; price: number | null; source: QuickViewTarget["source"] };

const brl = (v: number | null) => v === null ? "Sob consulta" : v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** Sites que o desenvolvedor publicou: anúncios aprovados no marketplace + projetos da vitrine. */
export function DeveloperSitesGallery({ developerId, emptyText = "Nenhum site publicado ainda." }: { developerId: string; emptyText?: string }) {
  const [sites, setSites] = useState<Site[] | null>(null);
  const [quickView, setQuickView] = useState<QuickViewTarget | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([
      supabase.from("marketplace_templates").select("id,name,price,cover_images").eq("dev_id", developerId).eq("status", "approved").order("created_at", { ascending: false }),
      supabase.from("projects").select("id,name,cover_url").eq("developer_id", developerId).eq("show_in_gallery", true).order("created_at", { ascending: false }),
    ]).then(([templates, projects]) => {
      if (!active) return;
      const t: Site[] = (templates.data ?? []).map((row: { id: string; name: string; price: unknown; cover_images: unknown }) => {
        const price = Number(row.price);
        return {
          id: row.id, name: row.name, source: "marketplace_template",
          price: row.price === null || row.price === "" || !Number.isFinite(price) ? null : price,
          cover: Array.isArray(row.cover_images) && typeof row.cover_images[0] === "string" ? row.cover_images[0] : null,
        };
      });
      const p: Site[] = (projects.data ?? []).map((row: { id: string; name: string; cover_url: string | null }) => ({ id: row.id, name: row.name, cover: row.cover_url, price: null, source: "project" }));
      setSites([...t, ...p]);
    });
    return () => { active = false; };
  }, [developerId]);

  if (sites === null) {
    return <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{[0, 1, 2].map((i) => <div key={i} className="aspect-[16/10] animate-pulse rounded-xl bg-foreground/[0.06]" />)}</div>;
  }
  if (sites.length === 0) {
    return <p className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-surface-border px-6 py-10 text-center text-[13px] text-foreground/55"><LayoutTemplate className="h-4 w-4" /> {emptyText}</p>;
  }
  return (
    <>
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {sites.map((site) => (
          <button key={`${site.source}:${site.id}`} type="button" onClick={() => setQuickView({ id: site.id, source: site.source })} className="group text-left">
            <div className="aspect-[16/10] overflow-hidden rounded-xl border border-surface-border bg-[#09090b] transition-colors group-hover:border-foreground/25">
              {site.cover ? <ProgressiveImage src={site.cover} alt={site.name} className="h-full w-full object-contain" /> : <div className="flex h-full items-center justify-center text-2xl font-semibold uppercase text-foreground/15">{site.name.slice(0, 2)}</div>}
            </div>
            <div className="mt-2.5 flex items-center justify-between gap-2">
              <span className="truncate text-sm font-medium transition-colors group-hover:text-accent">{site.name}</span>
              <span className="shrink-0 text-xs text-foreground/55">{site.source === "project" ? "Vitrine" : brl(site.price)}</span>
            </div>
          </button>
        ))}
      </div>
      <ProductQuickView target={quickView} onClose={() => setQuickView(null)} />
    </>
  );
}
