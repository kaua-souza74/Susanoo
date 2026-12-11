"use client";
import { SelectMenu } from "@/components/ui/select-menu";

import { useEffect, useState } from "react";
import { MarketplaceSellerRequests } from "./MarketplaceSellerRequests";
import { MarketplaceModerationReviews } from "./MarketplaceModerationReviews";

type Developer = { id: string; name: string | null; role: string };

export function MarketplaceSellerAuthorization() {
  const [developers, setDevelopers] = useState<Developer[]>([]);
  const [selected, setSelected] = useState("");
  const [authorized, setAuthorized] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const response = await fetch("/api/admin/team", { cache: "no-store" });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Não foi possível carregar a equipe.");
        if (!cancelled) setDevelopers((result.team ?? []).filter((row: Developer) => row.role === "developer"));
      } catch (failure) {
        if (!cancelled) setError(failure instanceof Error ? failure.message : "Não foi possível carregar a equipe.");
      }
    })();
    return () => { cancelled = true; };
  }, []);

  async function inspectOrChange(method: "GET" | "POST" | "DELETE") {
    if (!selected) return;
    if (method !== "GET" && !window.confirm(method === "POST" ? "Conceder a este desenvolvedor autorização para enviar produtos à moderação?" : "Revogar a autorização para novas submissões? Os produtos existentes serão preservados.")) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/admin/marketplace/sellers/${selected}`, { method, cache: "no-store" });
      const result = await response.json();
      if (!response.ok || typeof result.authorized !== "boolean") throw new Error(result.error || "A operação não foi confirmada.");
      setAuthorized(result.authorized);
    } catch (failure) {
      setAuthorized(null);
      setError(failure instanceof Error ? failure.message : "Não foi possível consultar a autorização.");
    } finally { setBusy(false); }
  }

  return <><MarketplaceModerationReviews /><MarketplaceSellerRequests /><section aria-labelledby="seller-access-title" className="mb-8 rounded-2xl border border-surface-border bg-surface p-5">
    <h2 id="seller-access-title" className="font-bold">Autorização de vendedores</h2>
    <p className="mt-2 text-sm text-foreground/60">O perfil de desenvolvedor permite usar o workspace. O envio de produtos exige uma concessão administrativa individual, e cada produto continua sujeito à moderação.</p>
    <label htmlFor="seller-developer" className="mt-4 block text-sm font-semibold">Desenvolvedor</label>
    <div className="mt-2 flex flex-wrap gap-3">
      <SelectMenu id="seller-developer" className="min-w-0 flex-1" triggerClassName="rounded-xl p-3 text-sm" disabled={busy} value={selected} placeholder="Selecione um desenvolvedor" onChange={v => { setSelected(v); setAuthorized(null); setError(null); }} options={developers.map(developer => ({ value: developer.id, label: developer.name || developer.id }))} />
      <button type="button" disabled={!selected || busy} onClick={() => void inspectOrChange("GET")} className="rounded-xl border border-surface-border px-4 text-sm font-bold disabled:opacity-50">Consultar autorização</button>
      {authorized !== null && <button type="button" disabled={busy} onClick={() => void inspectOrChange(authorized ? "DELETE" : "POST")} className="rounded-xl bg-accent px-4 py-3 text-sm font-bold text-white disabled:opacity-50">{authorized ? "Revogar autorização" : "Autorizar submissões"}</button>}
    </div>
    {authorized !== null && <p role="status" className="mt-3 text-sm">{authorized ? "Vendedor autorizado para submissões." : "Sem autorização comercial ativa."}</p>}
    {error && <p role="alert" className="mt-3 text-sm text-red-500">{error}</p>}
  </section></>;
}
