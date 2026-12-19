"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { AlertTriangle, Loader2, X } from "lucide-react";
import { supabase } from "@/lib/supabase";

const PHRASE = "excluir minha conta";

export default function DeleteAccountDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const matches = typed.trim().toLowerCase() === PHRASE;

  useEffect(() => {
    if (!open) return;
    const t = window.setTimeout(() => inputRef.current?.focus(), 50);
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !busy) onClose(); };
    document.addEventListener("keydown", onKey);
    return () => { window.clearTimeout(t); document.removeEventListener("keydown", onKey); };
  }, [open, busy, onClose]);

  const close = () => {
    if (busy) return;
    setTyped("");
    setError(null);
    onClose();
  };

  const confirm = async () => {
    if (!matches || busy) return;
    setBusy(true);
    setError(null);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) throw new Error("Sua sessão expirou. Entre de novo para continuar.");
      const res = await fetch("/api/account/deletion", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({ confirmation: typed }),
      });
      const result = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(result.error || "Não foi possível excluir a conta.");
      await supabase.auth.signOut({ scope: "local" }).catch(() => undefined);
      window.location.replace("/");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível excluir a conta.");
      setBusy(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-account-title"
            initial={{ opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.98 }}
            transition={{ duration: 0.18 }}
            className="w-full max-w-md rounded-2xl bg-surface p-6 shadow-2xl ring-1 ring-surface-border"
          >
            <div className="flex items-start justify-between gap-4">
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-red-500/10 text-red-400"><AlertTriangle className="h-5 w-5" /></span>
              <button type="button" onClick={close} disabled={busy} aria-label="Fechar" className="rounded-lg p-1.5 text-foreground/50 transition-colors hover:bg-foreground/5 hover:text-foreground disabled:opacity-40"><X className="h-4 w-4" /></button>
            </div>
            <h2 id="delete-account-title" className="mt-4 text-lg font-semibold">Excluir conta</h2>
            <ul className="mt-3 space-y-1.5 text-[13px] leading-relaxed text-foreground/65">
              <li>• Sua conta fica desativada na hora e some do site.</li>
              <li>• Você tem 30 dias para desistir: é só entrar de novo.</li>
              <li>• Depois disso, seus dados pessoais, curtidas e carrinho são apagados de vez.</li>
              <li>• Compras e pagamentos ficam guardados sem seu nome, como registro financeiro.</li>
            </ul>
            <label className="mt-5 grid gap-1.5">
              <span className="text-[13px] text-foreground/70">Para confirmar, digite <strong className="font-semibold text-foreground">{PHRASE}</strong></span>
              <input
                ref={inputRef}
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") void confirm(); }}
                autoComplete="off"
                spellCheck={false}
                disabled={busy}
                placeholder={PHRASE}
                className="h-10 w-full rounded-lg bg-foreground/[0.05] px-3 text-sm outline-none ring-1 ring-transparent transition placeholder:text-foreground/30 focus:bg-foreground/[0.07] focus:ring-red-500/40"
              />
            </label>
            {error && <p role="alert" className="mt-3 text-[13px] text-red-400">{error}</p>}
            <div className="mt-6 flex justify-end gap-2">
              <button type="button" onClick={close} disabled={busy} className="h-9 rounded-lg px-4 text-[13px] ring-1 ring-surface-border transition-colors hover:bg-foreground/5 disabled:opacity-40">Cancelar</button>
              <button type="button" onClick={() => void confirm()} disabled={!matches || busy} className="flex h-9 items-center gap-2 rounded-lg bg-red-500 px-4 text-[13px] font-medium text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40">
                {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Excluir conta
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
