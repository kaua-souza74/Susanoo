"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { AlertCircle, CheckCircle2, Loader2, Save } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";

type ProfileOption = { id: string; name: string | null; email: string | null; role: string };

export function AddSiteForm({ onSuccess }: { isAdmin?: boolean; onSuccess?: () => void }) {
  const [profiles, setProfiles] = useState<ProfileOption[]>([]);
  const [name, setName] = useState("");
  const [clientId, setClientId] = useState("");
  const [developerId, setDeveloperId] = useState("");
  const [deployUrl, setDeployUrl] = useState("");
  const [productType, setProductType] = useState("ready_made");
  const [loadingProfiles, setLoadingProfiles] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const loadProfiles = async () => {
      setLoadingProfiles(true);
      setError(null);
      try {
        const response = await fetch("/api/admin/clients", { cache: "no-store" });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Não foi possível carregar os clientes.");
        if (!Array.isArray(result.clients)) throw new Error("A resposta de perfis administrativos é inválida.");
        if (active) setProfiles(result.clients);
      } catch (loadError) {
        if (active) setError(loadError instanceof Error ? loadError.message : "Não foi possível carregar os perfis.");
      } finally {
        if (active) setLoadingProfiles(false);
      }
    };
    void loadProfiles();
    return () => { active = false; };
  }, []);

  const clients = useMemo(() => profiles.filter((profile) => profile.role === "client"), [profiles]);
  const developers = useMemo(() => profiles.filter((profile) => profile.role === "developer"), [profiles]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setSuccess(null);
    if (!name.trim()) return setError("Informe o nome do projeto.");
    if (!clientId) return setError("Selecione o cliente responsável.");

    setSaving(true);
    try {
      const response = await fetch("/api/admin/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          client_id: clientId,
          developer_id: developerId || null,
          deploy_url: deployUrl.trim() || null,
          product_type: productType,
          show_in_gallery: false,
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Não foi possível criar o projeto.");
      setSuccess("Projeto operacional criado com status inicial e progresso zero.");
      setName("");
      setClientId("");
      setDeveloperId("");
      setDeployUrl("");
      onSuccess?.();
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Não foi possível criar o projeto.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="mx-auto w-full max-w-3xl rounded-3xl border border-surface-border bg-surface p-6 shadow-sm md:p-8">
      <div className="mb-6">
        <p className="text-xs font-semibold text-accent">Projeto operacional</p>
        <h1 className="mt-2 text-3xl font-semibold text-foreground">Adicionar projeto contratado</h1>
        <p className="mt-2 text-sm leading-6 text-foreground/70">Cadastre um projeto que o cliente contratou fora do Marketplace. Ele começa em desenvolvimento, com progresso zero, e não aparece na vitrine.</p>
      </div>

      {error && <div role="alert" className="mb-5 flex gap-2 rounded-xl border border-red-500/20 bg-red-500/5 p-3 text-sm text-red-500"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />{error}</div>}
      {success && <div role="status" className="mb-5 flex gap-2 rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-3 text-sm text-emerald-600"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />{success}</div>}

      {loadingProfiles ? <div role="status" aria-label="Carregando perfis" aria-busy="true" className="space-y-5">{Array.from({ length: 4 }, (_, index) => <div key={index}><Skeleton className="mb-2 h-3 w-28" /><Skeleton className="h-12 w-full rounded-xl" /></div>)}</div> : (
        <form onSubmit={handleSubmit} className="space-y-5">
          <label className="block space-y-2"><span className="text-xs font-bold text-foreground/65">Nome do projeto *</span><input required maxLength={255} value={name} onChange={(event) => setName(event.target.value)} className="w-full rounded-xl border border-surface-border bg-background px-4 py-3 text-sm outline-none focus:border-accent" placeholder="Ex.: Loja virtual da Empresa" /></label>
          <div className="grid gap-5 md:grid-cols-2">
            <label className="block space-y-2"><span className="text-xs font-bold text-foreground/65">Cliente responsável *</span><select required value={clientId} onChange={(event) => setClientId(event.target.value)} className="w-full rounded-xl border border-surface-border bg-background px-4 py-3 text-sm outline-none focus:border-accent"><option value="">Selecione um cliente</option>{clients.map((profile) => <option key={profile.id} value={profile.id}>{profile.name || profile.email || profile.id}</option>)}</select></label>
            <label className="block space-y-2"><span className="text-xs font-bold text-foreground/65">Desenvolvedor atribuído</span><select value={developerId} onChange={(event) => setDeveloperId(event.target.value)} className="w-full rounded-xl border border-surface-border bg-background px-4 py-3 text-sm outline-none focus:border-accent"><option value="">Ainda não atribuído</option>{developers.map((profile) => <option key={profile.id} value={profile.id}>{profile.name || profile.email || profile.id}</option>)}</select></label>
          </div>
          <div className="grid gap-5 md:grid-cols-2">
            <label className="block space-y-2"><span className="text-xs font-bold text-foreground/65">Tipo</span><select value={productType} onChange={(event) => setProductType(event.target.value)} className="w-full rounded-xl border border-surface-border bg-background px-4 py-3 text-sm outline-none focus:border-accent"><option value="ready_made">Site / projeto</option><option value="template">Template</option></select></label>
            <label className="block space-y-2"><span className="text-xs font-bold text-foreground/65">URL de deploy ou domínio</span><input maxLength={255} value={deployUrl} onChange={(event) => setDeployUrl(event.target.value)} className="w-full rounded-xl border border-surface-border bg-background px-4 py-3 text-sm outline-none focus:border-accent" placeholder="https://..." /></label>
          </div>
          {!clients.length && <p role="alert" className="text-sm text-amber-600">Nenhum perfil cliente disponível para atribuição. A criação fica bloqueada até haver um cliente válido.</p>}
          <div className="flex justify-end border-t border-surface-border pt-5"><button type="submit" disabled={saving || !clients.length} className="inline-flex items-center gap-2 rounded-xl bg-accent px-6 py-3 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-50">{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}{saving ? "Criando..." : "Criar projeto"}</button></div>
        </form>
      )}
      <p className="mt-5 border-t border-surface-border pt-4 text-xs leading-5 text-foreground/60">Preço, parcelamento e imagens de venda ficam no cadastro de sites do Marketplace, não aqui.</p>
    </section>
  );
}
