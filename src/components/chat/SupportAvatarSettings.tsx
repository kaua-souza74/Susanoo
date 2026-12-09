"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, Loader2, ShieldAlert, Trash2 } from "lucide-react";
import { SUPPORT_AVATAR_MAX_BYTES, SUPPORT_AVATAR_TYPES, SUPPORT_DISPLAY_NAME } from "@/lib/branding/support-avatar";

/** Admin control: set the profile picture clients see on the support conversation. */
export function SupportAvatarSettings() {
  const [url, setUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    fetch("/api/branding/support-avatar", { cache: "no-store" })
      .then(res => res.json())
      .then(data => setUrl(data?.url ?? null))
      .catch(() => {});
  }, []);

  const upload = async (file: File) => {
    setError(null);
    if (!SUPPORT_AVATAR_TYPES[file.type]) return setError("Use JPEG, PNG ou WebP.");
    if (file.size > SUPPORT_AVATAR_MAX_BYTES) return setError("A imagem deve ter até 2 MB.");
    setBusy(true);
    try {
      const body = new FormData();
      body.append("file", file);
      const res = await fetch("/api/admin/branding/support-avatar", { method: "POST", body });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || "Não foi possível enviar a imagem.");
      setUrl(data.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível enviar a imagem.");
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const remove = async () => {
    setError(null);
    setBusy(true);
    try {
      const res = await fetch("/api/admin/branding/support-avatar", { method: "DELETE" });
      if (!res.ok) throw new Error();
      setUrl(null);
    } catch {
      setError("Não foi possível remover a imagem.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mb-3 flex items-center gap-3 rounded-xl border border-surface-border p-2.5">
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        disabled={busy}
        aria-label="Trocar foto do suporte"
        className="group relative h-10 w-10 shrink-0 overflow-hidden rounded-full bg-accent text-white"
      >
        {url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={url} alt="Foto de perfil do suporte Susanoo" className="h-full w-full object-cover" />
        ) : (
          <span className="flex h-full w-full items-center justify-center"><ShieldAlert className="h-4 w-4" /></span>
        )}
        <span className="absolute inset-0 flex items-center justify-center bg-black/55 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" />}
        </span>
      </button>
      <div className="min-w-0 flex-1">
        <p className="truncate text-xs font-medium text-foreground/85">{SUPPORT_DISPLAY_NAME}</p>
        <p className="truncate text-[11px] text-foreground/60">{error ? <span className="text-red-500">{error}</span> : "Foto vista pelos clientes"}</p>
      </div>
      {url && (
        <button type="button" onClick={() => void remove()} disabled={busy} aria-label="Remover foto do suporte" className="flex h-8 w-8 items-center justify-center rounded-lg text-foreground/55 transition-colors hover:bg-red-500/10 hover:text-red-500">
          <Trash2 className="h-4 w-4" />
        </button>
      )}
      <input ref={inputRef} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={event => { const file = event.target.files?.[0]; if (file) void upload(file); }} />
    </div>
  );
}
