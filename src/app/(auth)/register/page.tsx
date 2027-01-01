"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertCircle,
  BriefcaseBusiness,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  LoaderCircle,
  Store,
} from "lucide-react";
import { useCaptcha } from "@/components/auth/use-captcha";
import { supabase } from "@/lib/supabase";
import { markPendingLoginMethod, saveLastLoginMethod } from "@/lib/last-login-method";
import { PageSkeleton } from "@/components/ui/skeleton";
import { AuthAlert, GitHubIcon, GoogleIcon, OtpInput, describeAuthError } from "@/components/auth/auth-ui";

type AccountRole = "client" | "developer";
type OAuthProvider = "google" | "github";
type RegisterStatus = "idle" | "loading" | "success";
type RegisterStep = "details" | "confirmation";

const OTP_LENGTH = 6;
const RESEND_SECONDS = 60;

function RegisterForm() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const { getToken, captcha } = useCaptcha();
  const [role, setRole] = useState<AccountRole>(() => searchParams.get("role") === "developer" ? "developer" : "client");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [status, setStatus] = useState<RegisterStatus>("idle");
  const [step, setStep] = useState<RegisterStep>("details");
  const [verificationCode, setVerificationCode] = useState("");
  const [resendIn, setResendIn] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [oauthLoading, setOAuthLoading] = useState<OAuthProvider | null>(null);

  useEffect(() => {
    if (resendIn <= 0) return;
    const timer = window.setTimeout(() => setResendIn((value) => value - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [resendIn]);

  const passwordChecks = useMemo(() => [
    { label: "8 caracteres", valid: password.length >= 8 },
    { label: "1 maiúscula", valid: /[A-Z]/.test(password) },
    { label: "1 símbolo", valid: /[!@#$%^&*(),.?":{}|<>]/.test(password) },
  ], [password]);
  const passwordIsValid = passwordChecks.every((check) => check.valid);

  const chooseRole = (nextRole: AccountRole) => {
    setRole(nextRole);
    router.replace(`/register?role=${nextRole}`, { scroll: false });
  };

  const handleOAuthSignup = async (provider: OAuthProvider) => {
    setErrorMessage(null);
    setInfoMessage(null);
    setOAuthLoading(provider);
    localStorage.setItem("susanoo_oauth_signup_role", role);
    markPendingLoginMethod(provider);

    const { error } = await supabase.auth.signInWithOAuth({
      provider,
      options: { redirectTo: `${window.location.origin}/welcome` },
    });

    if (error) {
      localStorage.removeItem("susanoo_oauth_signup_role");
      setOAuthLoading(null);
      setErrorMessage(describeAuthError(error.message, `Não foi possível continuar com ${provider === "google" ? "Google" : "GitHub"}. Tente novamente.`));
    }
  };

  const handleRegister = async (event: React.FormEvent) => {
    event.preventDefault();
    setStatus("loading");
    setErrorMessage(null);
    setInfoMessage(null);

    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        emailRedirectTo: `${window.location.origin}/welcome`,
        captchaToken: await getToken(),
        data: {
          full_name: name.trim(),
          role,
          onboarding_completed: false,
        },
      },
    });

    if (error) {
      setErrorMessage(
        /rate limit|security purposes|too many/i.test(error.message)
          ? describeAuthError(error.message, "Não foi possível criar a conta.")
          : "Não foi possível criar a conta agora. Confira os dados e tente novamente mais tarde.",
      );
      setStatus("idle");
      return;
    }

    if (!data.user) {
      setErrorMessage("Não foi possível iniciar a confirmação. Tente novamente em alguns instantes.");
      setStatus("idle");
      return;
    }

    if (!data.session) {
      setStep("confirmation");
      setVerificationCode("");
      setResendIn(RESEND_SECONDS);
      setInfoMessage("Se este e-mail puder ser cadastrado, enviaremos um código de confirmação. Verifique também o spam.");
      setStatus("idle");
      return;
    }

    finishRegistration(data.user.id);
  };

  const finishRegistration = (userId: string) => {
    const accountType = role === "developer" ? "Desenvolvedor" : "Comércio";
    localStorage.setItem("susanoo_profile_type", accountType);
    saveLastLoginMethod("password");
    localStorage.setItem("susanoo:" + userId + ":welcome-completed", "false");
    localStorage.setItem(
      "susanoo:" + userId + ":" + (role === "developer" ? "dev-profile" : "client-profile"),
      JSON.stringify({ name: name.trim(), email: email.trim(), completed: false }),
    );
    window.dispatchEvent(new Event("profileTypeChanged"));

    setStatus("success");
    window.setTimeout(() => router.replace("/welcome"), 900);
  };

  const confirmRegistration = async (event: React.FormEvent) => {
    event.preventDefault();
    setStatus("loading");
    setErrorMessage(null);
    setInfoMessage(null);

    // Supabase usa type="email" para o OTP de confirmação e para o login por código.
    const { data, error } = await supabase.auth.verifyOtp({
      email: email.trim(),
      token: verificationCode,
      type: "email",
    });

    if (error) {
      setErrorMessage(describeAuthError(error.message, "Código inválido ou expirado. Confira o código ou peça outro."));
      setStatus("idle");
      return;
    }

    if (!data.user || !data.session) {
      setErrorMessage("O código foi confirmado, mas não conseguimos iniciar sua sessão. Tente entrar novamente.");
      setStatus("idle");
      return;
    }

    finishRegistration(data.user.id);
  };

  const resendConfirmationCode = async () => {
    setStatus("loading");
    setErrorMessage(null);
    setInfoMessage(null);
    const { error } = await supabase.auth.resend({
      type: "signup",
      email: email.trim(),
      options: { emailRedirectTo: `${window.location.origin}/welcome`, captchaToken: await getToken() },
    });
    setStatus("idle");

    if (error) {
      setErrorMessage(
        /rate limit|security purposes|too many/i.test(error.message)
          ? describeAuthError(error.message, "Não foi possível reenviar o código.")
          : "Não foi possível reenviar o código. Aguarde um pouco e tente novamente.",
      );
      return;
    }

    setResendIn(RESEND_SECONDS);
    setInfoMessage("Enviamos outro código. Use o mais recente que chegou à sua caixa de entrada.");
  };

  const returnToDetails = () => {
    setStep("details");
    setVerificationCode("");
    setErrorMessage(null);
    setInfoMessage(null);
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45, ease: "easeOut" }}
      className="mx-auto w-full"
    >
      <span className="mb-3 block text-[10px] font-black uppercase tracking-[0.24em] text-violet-400">Nova conta Susanoo</span>
      <h2 className="text-3xl font-black tracking-[-0.045em] text-white sm:text-4xl">
        {step === "details" ? "Comece do seu jeito." : "Confirme seu e-mail."}
      </h2>
      <p className="mb-5 mt-2 text-sm font-medium leading-relaxed text-white/45">
        {step === "details"
          ? "Crie apenas o acesso agora. Os dados do perfil serão pedidos quando realmente forem necessários."
          : "Digite o código de 6 dígitos que enviamos para " + email.trim() + "."}
      </p>

      {step === "details" ? (
      <div className="mb-5 grid grid-cols-2 gap-2 rounded-2xl bg-white/[0.04] p-1.5 ring-1 ring-inset ring-white/10" aria-label="Tipo de conta">
        <button
          type="button"
          onClick={() => chooseRole("client")}
          disabled={status !== "idle" || oauthLoading !== null}
          aria-pressed={role === "client"}
          className={`flex min-h-12 items-center justify-center gap-2 rounded-xl px-3 text-xs font-black transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 ${role === "client" ? "bg-violet-600 text-white shadow-lg shadow-violet-950/40" : "text-white/45 hover:bg-white/5 hover:text-white"}`}
        >
          <Store className="h-4 w-4" /> Quero contratar
        </button>
        <button
          type="button"
          onClick={() => chooseRole("developer")}
          disabled={status !== "idle" || oauthLoading !== null}
          aria-pressed={role === "developer"}
          className={`flex min-h-12 items-center justify-center gap-2 rounded-xl px-3 text-xs font-black transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 ${role === "developer" ? "bg-violet-600 text-white shadow-lg shadow-violet-950/40" : "text-white/45 hover:bg-white/5 hover:text-white"}`}
        >
          <BriefcaseBusiness className="h-4 w-4" /> Sou dev
        </button>
      </div>
      ) : null}

      <AnimatePresence>
        {errorMessage ? (
          <motion.div
            role="alert"
            aria-live="polite"
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className="mb-4 flex items-start gap-3 rounded-2xl bg-red-500/10 px-4 py-3 text-sm text-red-300 ring-1 ring-red-500/20"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{errorMessage}</span>
          </motion.div>
        ) : null}
      </AnimatePresence>
      {infoMessage ? <div className="mb-4"><AuthAlert tone="info">{infoMessage}</AuthAlert></div> : null}

      {step === "details" ? (
        <>
          <div className="mb-3 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => void handleOAuthSignup("google")}
              disabled={status !== "idle" || oauthLoading !== null}
              className="flex h-11 items-center justify-center gap-2 rounded-2xl bg-white px-3 text-xs font-bold text-[#171717] transition-colors hover:bg-white/90 disabled:pointer-events-none disabled:opacity-55 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400"
            >
              {oauthLoading === "google" ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <GoogleIcon />}
              {oauthLoading === "google" ? "Abrindo..." : "Google"}
            </button>
            <button
              type="button"
              onClick={() => void handleOAuthSignup("github")}
              disabled={status !== "idle" || oauthLoading !== null}
              className="flex h-11 items-center justify-center gap-2 rounded-2xl bg-white/[0.06] px-3 text-xs font-bold text-white ring-1 ring-inset ring-white/10 transition-colors hover:bg-white/10 disabled:pointer-events-none disabled:opacity-55 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400"
            >
              {oauthLoading === "github" ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <GitHubIcon />}
              {oauthLoading === "github" ? "Abrindo..." : "GitHub"}
            </button>
          </div>
          <div className="mb-4 flex items-center gap-3 text-[11px] font-medium text-white/30" aria-hidden="true">
            <span className="h-px flex-1 bg-white/10" />
            ou crie com e-mail
            <span className="h-px flex-1 bg-white/10" />
          </div>
        </>
      ) : null}

      {step === "details" ? (
      <form onSubmit={handleRegister} className="flex flex-col gap-3.5">
        <div>
          <label htmlFor="register-name" className="mb-1.5 block text-xs font-bold text-white/65">
            {role === "developer" ? "Seu nome" : "Seu nome ou empresa"}
          </label>
          <input
            id="register-name"
            type="text"
            autoComplete="name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            disabled={status === "success"}
            className="h-12 w-full rounded-2xl bg-white/[0.055] px-4 text-sm font-medium text-white ring-1 ring-inset ring-white/10 outline-none transition-all placeholder:text-white/25 hover:ring-white/20 focus:ring-2 focus:ring-violet-500 disabled:opacity-60"
            placeholder={role === "developer" ? "Como você quer ser chamado?" : "Quem está criando este projeto?"}
            required
          />
        </div>

        <div>
          <label htmlFor="register-email" className="mb-1.5 block text-xs font-bold text-white/65">E-mail</label>
          <input
            id="register-email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            disabled={status === "success"}
            className="h-12 w-full rounded-2xl bg-white/[0.055] px-4 text-sm font-medium text-white ring-1 ring-inset ring-white/10 outline-none transition-all placeholder:text-white/25 hover:ring-white/20 focus:ring-2 focus:ring-violet-500 disabled:opacity-60"
            placeholder="voce@empresa.com.br"
            required
          />
        </div>

        <div>
          <label htmlFor="register-password" className="mb-1.5 block text-xs font-bold text-white/65">Senha</label>
          <div className="relative">
            <input
              id="register-password"
              type={showPassword ? "text" : "password"}
              autoComplete="new-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              disabled={status === "success"}
              className="h-12 w-full rounded-2xl bg-white/[0.055] px-4 pr-14 text-sm font-medium text-white ring-1 ring-inset ring-white/10 outline-none transition-all placeholder:text-white/25 hover:ring-white/20 focus:ring-2 focus:ring-violet-500 disabled:opacity-60"
              placeholder="Crie uma senha segura"
              minLength={8}
              required
            />
            <button
              type="button"
              onClick={() => setShowPassword((current) => !current)}
              aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
              className="absolute right-2 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-xl text-white/35 hover:bg-white/5 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500"
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {passwordChecks.map((check) => (
              <span key={check.label} className={`inline-flex items-center gap-1 rounded-full px-2 py-1 text-[10px] font-bold ring-1 ring-inset ${check.valid ? "bg-emerald-500/10 text-emerald-300 ring-emerald-500/20" : "bg-white/[0.035] text-white/30 ring-white/10"}`}>
                <Check className="h-3 w-3" /> {check.label}
              </span>
            ))}
          </div>
        </div>

        <p className="text-xs leading-relaxed text-white/45">
          Para criar uma conta, é preciso ter 16 anos ou mais. Antes de continuar, consulte os <Link href="/termos" target="_blank" className="font-semibold text-violet-300 underline">Termos de Serviço</Link> e a <Link href="/privacidade" target="_blank" className="font-semibold text-violet-300 underline">Política de Privacidade</Link>.
        </p>

        <motion.button
          type="submit"
          disabled={status !== "idle" || !passwordIsValid}
          animate={status === "success" ? { scale: [1, 1.025, 1] } : { scale: 1 }}
          className={`mt-1 flex h-12 w-full items-center justify-center gap-2 rounded-2xl px-5 text-sm font-black text-white transition-colors active:scale-[0.98] disabled:pointer-events-none disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 ${status === "success" ? "bg-emerald-500 shadow-[0_14px_40px_rgba(16,185,129,0.3)] focus-visible:ring-emerald-400" : "bg-violet-600 shadow-[0_14px_40px_rgba(124,58,237,0.28)] hover:bg-violet-500 focus-visible:ring-violet-400"}`}
        >
          {status === "loading" ? <><LoaderCircle className="h-4 w-4 animate-spin" /> Criando conta...</> : status === "success" ? <><CheckCircle2 className="h-5 w-5" /> Conta criada</> : `Criar conta de ${role === "developer" ? "desenvolvedor" : "cliente"}`}
        </motion.button>
      </form>
      ) : (
      <form onSubmit={confirmRegistration} className="flex flex-col gap-4">
        <OtpInput
          value={verificationCode}
          onChange={setVerificationCode}
          length={OTP_LENGTH}
          disabled={status !== "idle"}
          autoFocus
        />
        <div className="flex items-center justify-between text-xs text-white/40">
          <button type="button" onClick={returnToDetails} disabled={status === "loading"} className="font-bold hover:text-white disabled:opacity-50">
            Trocar e-mail
          </button>
          {resendIn > 0 ? (
            <span className="tabular-nums">Reenviar em {resendIn}s</span>
          ) : (
            <button type="button" onClick={() => void resendConfirmationCode()} disabled={status !== "idle"} className="font-bold text-violet-400 hover:text-violet-300 hover:underline disabled:opacity-50">
              Reenviar código
            </button>
          )}
        </div>
        <p className="text-xs leading-relaxed text-white/60">
          Não chegou nada? Se este e-mail já tem conta, não enviamos código. <Link href="/login" className="font-bold text-violet-300 underline">Entre na conta</Link> ou <Link href="/forgot-password" className="font-bold text-violet-300 underline">crie uma nova senha</Link>.
        </p>
        <motion.button
          type="submit"
          disabled={status !== "idle" || verificationCode.length !== OTP_LENGTH}
          className="mt-1 flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-violet-600 px-5 text-sm font-black text-white shadow-[0_14px_40px_rgba(124,58,237,0.28)] transition-colors hover:bg-violet-500 disabled:pointer-events-none disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400"
        >
          {status === "loading" ? <><LoaderCircle className="h-4 w-4 animate-spin" /> Verificando...</> : status === "success" ? <><CheckCircle2 className="h-5 w-5" /> E-mail confirmado</> : "Confirmar e entrar"}
        </motion.button>
      </form>
      )}

      <div className="mt-4 empty:hidden">{captcha}</div>

      <p className="mt-5 text-center text-sm text-white/40">
        Já tem uma conta? <Link href="/login" className="font-bold text-white hover:text-violet-300 hover:underline">Entrar</Link>
      </p>
    </motion.div>
  );
}

export default function RegisterPage() {
  return (
    <Suspense fallback={<PageSkeleton variant="form" />}>
      <RegisterForm />
    </Suspense>
  );
}
