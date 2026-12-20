"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { motion } from "framer-motion";
import { ArrowLeft, MailCheck } from "lucide-react";
import { useCaptcha } from "@/components/auth/use-captcha";
import { supabase } from "@/lib/supabase";
import { AuthAlert, AuthSubmitButton, OtpInput, authInputClass, authLabelClass, describeAuthError, type SubmitState } from "@/components/auth/auth-ui";

const OTP_LENGTH = 6;
const RESEND_SECONDS = 60;

function ForgotPasswordForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [email, setEmail] = useState(searchParams.get("email") ?? "");
  const [step, setStep] = useState<"email" | "code">("email");
  const [code, setCode] = useState("");
  const [status, setStatus] = useState<SubmitState>("idle");
  const [resendIn, setResendIn] = useState(0);
  const [error, setError] = useState<string | null>(
    searchParams.get("error") === "expired" ? "O link de redefinição expirou ou já foi usado. Peça um novo." : null,
  );

  useEffect(() => {
    if (resendIn <= 0) return;
    const timer = window.setTimeout(() => setResendIn((value) => value - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [resendIn]);

  const { getToken, captcha } = useCaptcha();

  const sendEmail = async () => {
    setError(null);
    setStatus("loading");
    const { error: sendError } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/reset-password`,
      captchaToken: await getToken(),
    });
    setStatus("idle");
    // Mantém a mensagem neutra para não revelar se existe uma conta, mas não esconde falhas reais de envio.
    if (sendError) {
      setError(
        /rate limit|security purposes|too many/i.test(sendError.message)
          ? describeAuthError(sendError.message, "Não foi possível enviar agora.")
          : "Não foi possível enviar o código agora. Confira o e-mail e tente novamente mais tarde.",
      );
      return;
    }
    setCode("");
    setStep("code");
    setResendIn(RESEND_SECONDS);
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (step === "email") {
      await sendEmail();
      return;
    }
    setError(null);
    setStatus("loading");
    const { error: verifyError } = await supabase.auth.verifyOtp({ email: email.trim(), token: code, type: "recovery" });
    if (verifyError) {
      setError(describeAuthError(verifyError.message, "Código inválido ou expirado. Peça um novo código."));
      setStatus("idle");
      return;
    }
    setStatus("success");
    router.replace("/reset-password");
  };

  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}>
      <Link href="/login" className="mb-8 inline-flex items-center gap-2 rounded text-sm font-semibold text-white/45 transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500">
        <ArrowLeft className="h-4 w-4" /> Voltar para o login
      </Link>

      {step === "email" ? (
        <>
          <h2 className="text-3xl font-black tracking-[-0.045em] text-white sm:text-4xl">Recuperar senha</h2>
          <p className="mb-7 mt-2 text-sm font-medium leading-relaxed text-white/45">Informe o e-mail da sua conta. Enviaremos um código para criar uma nova senha.</p>
        </>
      ) : (
        <>
          <span className="mb-5 flex h-12 w-12 items-center justify-center rounded-2xl bg-violet-500/10 text-violet-300 ring-1 ring-violet-500/20"><MailCheck className="h-5 w-5" /></span>
          <h2 className="text-3xl font-black tracking-[-0.045em] text-white sm:text-4xl">Confira seu e-mail</h2>
          <p className="mb-7 mt-2 text-sm font-medium leading-relaxed text-white/45">
            Se existir uma conta com <span className="font-bold text-white/80">{email.trim()}</span>, você recebeu um código de {OTP_LENGTH} dígitos. Digite abaixo ou use o link do e-mail.
          </p>
        </>
      )}

      {error ? <div className="mb-4"><AuthAlert tone="error">{error}</AuthAlert></div> : null}

      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        {step === "email" ? (
          <div>
            <label htmlFor="forgot-email" className={authLabelClass}>E-mail</label>
            <input id="forgot-email" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} className={authInputClass} placeholder="voce@empresa.com.br" required autoFocus />
          </div>
        ) : (
          <div>
            <OtpInput value={code} onChange={setCode} length={OTP_LENGTH} disabled={status !== "idle"} autoFocus />
            <div className="mt-3 flex items-center justify-between text-xs text-white/40">
              <button type="button" onClick={() => { setStep("email"); setError(null); }} className="font-bold hover:text-white">Trocar e-mail</button>
              {resendIn > 0 ? (
                <span className="tabular-nums">Reenviar em {resendIn}s</span>
              ) : (
                <button type="button" onClick={() => void sendEmail()} className="font-bold text-violet-400 hover:text-violet-300 hover:underline">Reenviar código</button>
              )}
            </div>
          </div>
        )}
        <div className="mt-1">
          <AuthSubmitButton
            state={status}
            disabled={step === "code" && code.length < OTP_LENGTH}
            idleLabel={step === "email" ? "Enviar código" : "Continuar"}
            loadingLabel={step === "email" ? "Enviando..." : "Verificando..."}
            successLabel="Código confirmado"
          />
        </div>
        <div className="empty:hidden">{captcha}</div>
      </form>
    </motion.div>
  );
}

export default function ForgotPasswordPage() {
  return (
    <Suspense fallback={<div className="h-[24rem] w-full animate-pulse rounded-3xl bg-white/[0.025]" />}>
      <ForgotPasswordForm />
    </Suspense>
  );
}
