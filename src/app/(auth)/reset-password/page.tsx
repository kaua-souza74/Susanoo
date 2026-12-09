"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { Check, Eye, EyeOff, LoaderCircle } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { AuthAlert, AuthSubmitButton, authInputClass, authLabelClass, describeAuthError, type SubmitState } from "@/components/auth/auth-ui";

const MIN_LENGTH = 8;

type SessionState = "checking" | "ready" | "invalid";

/**
 * Chega aqui de três formas:
 * 1. Link do e-mail no fluxo implícito (#access_token=...&type=recovery) — o supabase-js lê o hash sozinho.
 * 2. Link com ?code=... (PKCE) ou ?token_hash=...&type=recovery (template customizado).
 * 3. Vindo de /forgot-password depois de validar o código de 6 dígitos (sessão já existe).
 */
export default function ResetPasswordPage() {
  const router = useRouter();
  const [sessionState, setSessionState] = useState<SessionState>("checking");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [status, setStatus] = useState<SubmitState>("idle");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const markReady = () => { if (!cancelled) setSessionState("ready"); };

    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      if (session && (event === "PASSWORD_RECOVERY" || event === "SIGNED_IN" || event === "INITIAL_SESSION")) markReady();
    });

    (async () => {
      const url = new URL(window.location.href);
      const hash = new URLSearchParams(url.hash.slice(1));
      if (hash.get("error") || url.searchParams.get("error")) {
        router.replace("/forgot-password?error=expired");
        return;
      }

      const code = url.searchParams.get("code");
      const tokenHash = url.searchParams.get("token_hash");
      if (code) {
        const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);
        if (exchangeError) { router.replace("/forgot-password?error=expired"); return; }
      } else if (tokenHash) {
        const { error: verifyError } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: "recovery" });
        if (verifyError) { router.replace("/forgot-password?error=expired"); return; }
      }
      if (code || tokenHash) window.history.replaceState(null, "", url.pathname);

      const { data } = await supabase.auth.getSession();
      if (data.session) { markReady(); return; }
      // Dá tempo do supabase-js processar o hash antes de concluir que não há sessão.
      window.setTimeout(async () => {
        const { data: retry } = await supabase.auth.getSession();
        if (cancelled) return;
        setSessionState(retry.session ? "ready" : "invalid");
      }, 1200);
    })();

    return () => { cancelled = true; listener.subscription.unsubscribe(); };
  }, [router]);

  const rules = [
    { ok: password.length >= MIN_LENGTH, label: `Pelo menos ${MIN_LENGTH} caracteres` },
    { ok: /[A-Za-z]/.test(password) && /\d/.test(password), label: "Letras e números" },
    { ok: password.length > 0 && password === confirmPassword, label: "As senhas coincidem" },
  ];
  const valid = rules.every((rule) => rule.ok);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!valid) return;
    setError(null);
    setStatus("loading");
    const { error: updateError } = await supabase.auth.updateUser({ password });
    if (updateError) {
      setError(describeAuthError(updateError.message, "Não foi possível salvar a nova senha. Tente novamente."));
      setStatus("idle");
      return;
    }
    setStatus("success");
    // Encerra a sessão de recuperação e pede login com a senha nova.
    await supabase.auth.signOut();
    window.setTimeout(() => router.replace("/login?reset=ok"), 900);
  };

  if (sessionState === "checking") {
    return (
      <div className="flex flex-col items-center gap-3 py-16 text-sm text-white/45" role="status">
        <LoaderCircle className="h-5 w-5 animate-spin text-violet-400" /> Validando seu link...
      </div>
    );
  }

  if (sessionState === "invalid") {
    return (
      <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
        <h2 className="text-3xl font-black tracking-[-0.045em] text-white sm:text-4xl">Link inválido</h2>
        <p className="mb-7 mt-2 text-sm font-medium leading-relaxed text-white/45">Este link de redefinição expirou ou já foi usado. Peça um novo para continuar.</p>
        <Link href="/forgot-password" className="flex h-12 w-full items-center justify-center rounded-2xl bg-violet-600 text-sm font-black text-white hover:bg-violet-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400">Pedir novo código</Link>
      </motion.div>
    );
  }

  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}>
      <h2 className="text-3xl font-black tracking-[-0.045em] text-white sm:text-4xl">Nova senha</h2>
      <p className="mb-7 mt-2 text-sm font-medium leading-relaxed text-white/45">Crie uma senha forte para proteger sua conta.</p>

      {error ? <div className="mb-4"><AuthAlert tone="error">{error}</AuthAlert></div> : null}

      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <div>
          <label htmlFor="new-password" className={authLabelClass}>Nova senha</label>
          <div className="relative">
            <input id="new-password" type={showPassword ? "text" : "password"} autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} className={`${authInputClass} pr-14`} placeholder="Mínimo de 8 caracteres" required minLength={MIN_LENGTH} autoFocus />
            <button type="button" onClick={() => setShowPassword((current) => !current)} aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"} className="absolute right-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-xl text-white/35 hover:bg-white/5 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500">
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>
        <div>
          <label htmlFor="confirm-password" className={authLabelClass}>Confirmar senha</label>
          <input id="confirm-password" type={showPassword ? "text" : "password"} autoComplete="new-password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} className={authInputClass} placeholder="Repita a nova senha" required />
        </div>

        <ul className="grid gap-1.5 text-xs" aria-label="Requisitos da senha">
          {rules.map((rule) => (
            <li key={rule.label} className={`flex items-center gap-2 transition-colors ${rule.ok ? "text-emerald-300" : "text-white/35"}`}>
              <span className={`flex h-4 w-4 items-center justify-center rounded-full ring-1 transition-colors ${rule.ok ? "bg-emerald-500/15 ring-emerald-500/40" : "ring-white/15"}`}>
                {rule.ok ? <Check className="h-2.5 w-2.5" /> : null}
              </span>
              {rule.label}
            </li>
          ))}
        </ul>

        <div className="mt-1">
          <AuthSubmitButton state={status} disabled={!valid} idleLabel="Salvar nova senha" loadingLabel="Salvando..." successLabel="Senha atualizada" />
        </div>
      </form>
    </motion.div>
  );
}

