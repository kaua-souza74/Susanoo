"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import type { User } from "@supabase/supabase-js";
import { ArrowLeft, BriefcaseBusiness, Eye, EyeOff, KeyRound, Mail, Store } from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";
import { takePostAuthPath } from "@/lib/post-auth";
import { useCaptcha } from "@/components/auth/use-captcha";
import { markPendingLoginMethod, saveLastLoginMethod, useLastLoginMethod } from "@/lib/last-login-method";
import { supabase } from "@/lib/supabase";
import { isUserAdmin } from "@/lib/admin/access";
import { getMarketplaceRoleDestination } from "@/lib/commerce/marketplace-route";
import { normalizeProfileRole } from "@/lib/commerce/account-role";
import {
  AuthAlert,
  AuthSubmitButton,
  GitHubIcon,
  GoogleIcon,
  LastUsedBadge,
  OtpInput,
  authInputClass,
  authLabelClass,
  describeAuthError,
  type SubmitState,
} from "@/components/auth/auth-ui";

type LoginRole = "client" | "developer";
type LoginMethod = "password" | "code";
type OAuthProvider = "google" | "github";

const OTP_LENGTH = 6;
const RESEND_SECONDS = 60;

function LoginForm() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const { getToken, captcha } = useCaptcha();
  const lastMethod = useLastLoginMethod();
  const role: LoginRole = searchParams.get("role") === "developer" ? "developer" : "client";

  const [method, setMethod] = useState<LoginMethod>("password");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [code, setCode] = useState("");
  const [codeSent, setCodeSent] = useState(false);
  const [resendIn, setResendIn] = useState(0);
  const [status, setStatus] = useState<SubmitState>("idle");
  const [oauthLoading, setOauthLoading] = useState<OAuthProvider | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(
    searchParams.get("error") === "oauth" ? "Não foi possível concluir o login social. Tente novamente." : null,
  );
  const [infoMessage, setInfoMessage] = useState<string | null>(
    searchParams.get("reset") === "ok" ? "Senha redefinida. Entre com a nova senha." : null,
  );

  useEffect(() => {
    if (resendIn <= 0) return;
    const timer = window.setTimeout(() => setResendIn((value) => value - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [resendIn]);

  const rememberProfileType = () => {
    localStorage.setItem("susanoo_profile_type", role === "developer" ? "Desenvolvedor" : "Comércio");
  };

  /** Regras pós-login compartilhadas por senha e código: valida o papel e decide o destino. */
  const finishSignIn = async (user: User | null, usedMethod: LoginMethod) => {
    setStatus("success");
    // Administrador entra pelo mesmo login e segue direto para o código do autenticador.
    if (isUserAdmin(user)) {
      saveLastLoginMethod(usedMethod);
      window.location.assign("/admin/login");
      return;
    }
    const { data: accountProfile } = user
      ? await supabase.from("profiles").select("role, onboarding_completed").eq("id", user.id).maybeSingle()
      : { data: null };
    const savedRole = normalizeProfileRole(accountProfile?.role);

    if (savedRole && savedRole !== role) {
      await supabase.auth.signOut();
      setErrorMessage(
        role === "developer"
          ? "Esta conta é de cliente. Entre pela opção “Quero contratar”."
          : "Esta conta é de desenvolvedor. Entre pela opção “Entrar como desenvolvedor”.",
      );
      setStatus("idle");
      return;
    }

    saveLastLoginMethod(usedMethod);
    const resolvedRole = savedRole ?? "client";
    localStorage.setItem("susanoo_profile_type", resolvedRole === "developer" ? "Desenvolvedor" : "Comércio");
    window.dispatchEvent(new Event("profileTypeChanged"));
    const hasFinishedWelcome = user
      ? accountProfile?.onboarding_completed === true ||
        user.user_metadata?.onboarding_completed === true ||
        localStorage.getItem(`susanoo:${user.id}:welcome-completed`) === "true"
      : false;
    const destination = !hasFinishedWelcome
      ? "/welcome"
      : takePostAuthPath() || getMarketplaceRoleDestination(resolvedRole);
    window.setTimeout(() => router.replace(destination), 550);
  };

  const resetFeedback = () => {
    setErrorMessage(null);
    setInfoMessage(null);
  };

  const handlePasswordLogin = async (event: React.FormEvent) => {
    event.preventDefault();
    resetFeedback();
    setStatus("loading");
    const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password, options: { captchaToken: await getToken() } });
    if (error) {
      setErrorMessage(describeAuthError(error.message, "E-mail ou senha incorretos."));
      setStatus("idle");
      return;
    }
    await finishSignIn(data.user, "password");
  };

  const sendCode = async () => {
    resetFeedback();
    setStatus("loading");
    const { error } = await supabase.auth.signInWithOtp({
      email: email.trim(),
      // Só entra quem já tem conta; cadastro continua pela tela de registro.
      options: { shouldCreateUser: false, captchaToken: await getToken() },
    });
    setStatus("idle");
    if (error) {
      setErrorMessage(describeAuthError(error.message, "Não foi possível enviar o código. Tente novamente."));
      return;
    }
    setCode("");
    setCodeSent(true);
    setResendIn(RESEND_SECONDS);
    setInfoMessage(`Enviamos um código de ${OTP_LENGTH} dígitos para ${email.trim()}.`);
  };

  const handleCodeSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!codeSent) {
      await sendCode();
      return;
    }
    resetFeedback();
    setStatus("loading");
    const { data, error } = await supabase.auth.verifyOtp({ email: email.trim(), token: code, type: "email" });
    if (error) {
      setErrorMessage(describeAuthError(error.message, "Código inválido ou expirado. Peça um novo código."));
      setStatus("idle");
      return;
    }
    await finishSignIn(data.user, "code");
  };

  const handleOAuth = async (provider: OAuthProvider) => {
    resetFeedback();
    setOauthLoading(provider);
    rememberProfileType();
    markPendingLoginMethod(provider);
    const { error } = await supabase.auth.signInWithOAuth({
      provider,
      options: { redirectTo: `${window.location.origin}/welcome` },
    });
    if (error) {
      setOauthLoading(null);
      setErrorMessage(`Não foi possível conectar com ${provider === "google" ? "o Google" : "o GitHub"}. Tente novamente.`);
    }
  };

  const switchMethod = (next: LoginMethod) => {
    if (next === method) return;
    setMethod(next);
    setCodeSent(false);
    setCode("");
    resetFeedback();
  };

  const busy = status !== "idle" || oauthLoading !== null;

  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }} className="mx-auto w-full">
      <span className="mb-3 flex items-center gap-2 text-[10px] font-black uppercase tracking-[0.24em] text-violet-400">
        {role === "developer" ? <BriefcaseBusiness className="h-3.5 w-3.5" /> : <Store className="h-3.5 w-3.5" />}
        {role === "developer" ? "Acesso do desenvolvedor" : "Acesso do cliente"}
      </span>
      <h2 className="text-3xl font-black tracking-[-0.045em] text-white sm:text-4xl">
        {role === "developer" ? "Volte a criar." : "Bem-vindo de volta."}
      </h2>
      <p className="mt-2 text-sm font-medium leading-relaxed text-white/45">
        {role === "developer" ? "Entre para publicar projetos e acompanhar clientes." : "Entre para descobrir sites e acompanhar suas entregas."}
      </p>

      {/* Login social primeiro: é o caminho mais rápido para a maioria. */}
      <div className="mt-7 grid grid-cols-2 gap-3">
        {(["google", "github"] as const).map((provider) => (
          <button
            key={provider}
            type="button"
            disabled={busy}
            onClick={() => void handleOAuth(provider)}
            className="relative flex h-12 items-center justify-center gap-2.5 rounded-2xl bg-white/[0.035] text-sm font-bold text-white/80 ring-1 ring-inset ring-white/10 transition-[background-color,transform] hover:bg-white/[0.07] hover:text-white active:scale-[0.985] disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500"
          >
            {oauthLoading === provider ? (
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/20 border-t-white" aria-hidden="true" />
            ) : provider === "google" ? <GoogleIcon /> : <GitHubIcon />}
            {provider === "google" ? "Google" : "GitHub"}
            {lastMethod === provider ? <LastUsedBadge /> : null}
          </button>
        ))}
      </div>

      <div className="my-6 flex items-center gap-4" aria-hidden="true">
        <span className="h-px flex-1 bg-white/10" />
        <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-white/30">ou com e-mail</span>
        <span className="h-px flex-1 bg-white/10" />
      </div>

      <div role="tablist" aria-label="Forma de acesso" className="mb-5 grid grid-cols-2 rounded-2xl bg-white/[0.035] p-1 ring-1 ring-inset ring-white/10">
        {([
          { id: "password", label: "Senha", Icon: KeyRound },
          { id: "code", label: "Código por e-mail", Icon: Mail },
        ] as const).map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={method === id}
            onClick={() => switchMethod(id)}
            className={`relative flex h-9 items-center justify-center gap-2 rounded-xl text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 ${method === id ? "text-white" : "text-white/45 hover:text-white/75"}`}
          >
            {method === id ? (
              <motion.span layoutId="login-method-pill" className="absolute inset-0 rounded-xl bg-white/[0.09] ring-1 ring-inset ring-white/10" transition={{ type: "spring", duration: 0.35, bounce: 0.15 }} />
            ) : null}
            <Icon className="relative h-3.5 w-3.5" />
            <span className="relative">{label}</span>
            {lastMethod === id ? <LastUsedBadge /> : null}
          </button>
        ))}
      </div>

      <div className="mb-4 space-y-3 empty:hidden">
        {errorMessage ? <AuthAlert tone="error">{errorMessage}</AuthAlert> : null}
        {infoMessage ? <AuthAlert tone="info">{infoMessage}</AuthAlert> : null}
      </div>

      <AnimatePresence mode="wait" initial={false}>
        {method === "password" ? (
          <motion.form key="password" onSubmit={handlePasswordLogin} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 8 }} transition={{ duration: 0.18 }} className="flex flex-col gap-4">
            <div>
              <label htmlFor="login-email" className={authLabelClass}>E-mail</label>
              <input id="login-email" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} className={authInputClass} placeholder="voce@empresa.com.br" required />
            </div>
            <div>
              <div className="mb-2 flex items-center justify-between gap-4">
                <label htmlFor="login-password" className="text-xs font-bold text-white/65">Senha</label>
                <Link href={`/forgot-password${email ? `?email=${encodeURIComponent(email.trim())}` : ""}`} className="rounded text-xs font-bold text-violet-400 hover:text-violet-300 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500">Esqueceu a senha?</Link>
              </div>
              <div className="relative">
                <input id="login-password" type={showPassword ? "text" : "password"} autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} className={`${authInputClass} pr-14`} placeholder="Digite sua senha" required />
                <button type="button" onClick={() => setShowPassword((current) => !current)} aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"} className="absolute right-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-xl text-white/35 hover:bg-white/5 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500">
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
            <div className="mt-1">
              <AuthSubmitButton state={status} disabled={oauthLoading !== null} idleLabel="Entrar" loadingLabel="Entrando..." successLabel="Acesso confirmado" />
            </div>
          </motion.form>
        ) : (
          <motion.form key="code" onSubmit={handleCodeSubmit} initial={{ opacity: 0, x: 8 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -8 }} transition={{ duration: 0.18 }} className="flex flex-col gap-4">
            {!codeSent ? (
              <div>
                <label htmlFor="login-code-email" className={authLabelClass}>E-mail</label>
                <input id="login-code-email" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} className={authInputClass} placeholder="voce@empresa.com.br" required />
                <p className="mt-2 text-xs text-white/35">Enviaremos um código de uso único. Sem senha.</p>
              </div>
            ) : (
              <div>
                <div className="mb-2 flex items-center justify-between gap-4">
                  <span className="text-xs font-bold text-white/65">Código de verificação</span>
                  <button type="button" onClick={() => { setCodeSent(false); setCode(""); resetFeedback(); }} className="inline-flex items-center gap-1 rounded text-xs font-bold text-white/45 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500">
                    <ArrowLeft className="h-3 w-3" /> Trocar e-mail
                  </button>
                </div>
                <OtpInput value={code} onChange={setCode} length={OTP_LENGTH} disabled={status !== "idle"} autoFocus />
                <p className="mt-3 text-xs text-white/40">
                  Não recebeu?{" "}
                  {resendIn > 0 ? (
                    <span className="tabular-nums">Reenviar em {resendIn}s</span>
                  ) : (
                    <button type="button" onClick={() => void sendCode()} className="font-bold text-violet-400 hover:text-violet-300 hover:underline">Reenviar código</button>
                  )}
                </p>
              </div>
            )}
            <div className="mt-1">
              <AuthSubmitButton
                state={status}
                disabled={oauthLoading !== null || (codeSent && code.length < OTP_LENGTH)}
                idleLabel={codeSent ? "Confirmar e entrar" : "Enviar código"}
                loadingLabel={codeSent ? "Verificando..." : "Enviando..."}
                successLabel="Acesso confirmado"
              />
            </div>
          </motion.form>
        )}
      </AnimatePresence>

      <div className="mt-4 empty:hidden">{captcha}</div>

      <div className="mt-7 space-y-2 text-center text-sm text-white/40">
        <p>Ainda não tem uma conta? <Link href={`/register?role=${role}`} className="font-bold text-white hover:text-violet-300 hover:underline">Criar conta</Link></p>
        <Link href={`/login?role=${role === "developer" ? "client" : "developer"}`} className="inline-flex font-bold text-violet-400 hover:text-violet-300 hover:underline">
          {role === "developer" ? "Quero contratar" : "Entrar como desenvolvedor"}
        </Link>
      </div>
    </motion.div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="h-[32rem] w-full animate-pulse rounded-3xl bg-white/[0.025]" />}>
      <LoginForm />
    </Suspense>
  );
}

