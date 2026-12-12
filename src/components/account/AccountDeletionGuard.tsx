"use client";

import { useEffect, useState } from "react";
import { Loader2, RotateCcw } from "lucide-react";
import { supabase } from "@/lib/supabase";

/** Quem entra com a conta em exclusão vê esta tela: reativar ou sair. */
export default function AccountDeletionGuard() {
  const [scheduledFor, setScheduledFor] = useState<string | null>(null);
  const [busy, setBusy] = useState<"restore" | "logout" | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      const { data } = await supabase
        .from("profiles")
        .select("deletion_requested_at,deletion_scheduled_for")
        .eq("id", user.id)
        .maybeSingle();
      if (active && data?.deletion_requested_at) setScheduledFor(data.deletion_scheduled_for ?? data.deletion_requested_at);
    })().catch(() => undefined);
    return () => { active = false; };
  }, []);

  if (!scheduledFor) return null;

  const restore = async () => {
    setBusy("restore");
    setError(null);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch("/api/account/deletion", {
        method: "DELETE",
        headers: { Authorization: `Bearer ${session?.access_token ?? ""}` },
      });
      if (!res.ok) throw new Error();
      window.location.reload();
    } catch {
      setError("Não foi possível reativar a conta. Tente novamente.");
      setBusy(null);
    }
  };

  const logout = async () => {
    setBusy("logout");
    await supabase.auth.signOut().catch(() => undefined);
    window.location.replace("/");
  };

  const date = new Date(scheduledFor).toLocaleDateString("pt-BR", { day: "2-digit", month: "long", year: "numeric" });

  return (
    <div className="fixed inset-0 z-[130] flex items-center justify-center bg-background/95 p-4 backdrop-blur">
      <div role="dialog" aria-modal="true" aria-labelledby="deletion-guard-title" className="w-full max-w-md rounded-2xl bg-surface p-6 text-center shadow-2xl ring-1 ring-surface-border">
        <h2 id="deletion-guard-title" className="text-lg font-semibold">Sua conta está desativada</h2>
        <p className="mt-2 text-sm leading-relaxed text-foreground/65">
          Você pediu a exclusão da conta. Seus dados serão apagados em <strong className="text-foreground">{date}</strong>. Até lá, você pode reativar e continuar de onde parou.
        </p>
        {error && <p role="alert" className="mt-3 text-[13px] text-red-400">{error}</p>}
        <div className="mt-6 grid gap-2">
          <button type="button" onClick={() => void restore()} disabled={busy !== null} className="flex h-10 items-center justify-center gap-2 rounded-xl bg-foreground text-sm font-semibold text-background transition-opacity hover:opacity-90 disabled:opacity-50">
            {busy === "restore" ? <Loader2 className="h-4 w-4 animate-spin" /> : <RotateCcw className="h-4 w-4" />} Reativar minha conta
          </button>
          <button type="button" onClick={() => void logout()} disabled={busy !== null} className="h-10 rounded-xl text-sm text-foreground/65 ring-1 ring-surface-border transition-colors hover:bg-foreground/5 disabled:opacity-50">
            Sair
          </button>
        </div>
      </div>
    </div>
  );
}
