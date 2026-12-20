"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { LoaderCircle, ShieldCheck } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { isUserAdmin } from "@/lib/admin/access";
import { establishAdminSession } from "@/lib/admin/session-client";
import { useCaptcha } from "@/components/auth/use-captcha";
import { AuthAlert, AuthSubmitButton, OtpInput, authInputClass, authLabelClass, describeAuthError } from "@/components/auth/auth-ui";

type Step =
  | { kind: "checking" }
  | { kind: "password" }
  | { kind: "enroll"; factorId: string; qrCode: string; secret: string }
  | { kind: "code"; factorId: string };

const CODE_LENGTH = 6;

export default function AdminLogin() {
  const [step, setStep] = useState<Step>({ kind: "checking" });
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);
  const { getToken, captcha } = useCaptcha();

  /** Decide o próximo passo pela sessão atual: senha, cadastro do autenticador, código ou painel. */
  const advance = useCallback(async () => {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) { setStep({ kind: "password" }); return; }
    if (!isUserAdmin(session.user)) {
      setStep({ kind: "password" });
      setError("A conta conectada não é de administrador. Entre com a conta certa.");
      return;
    }

    const { data: level, error: levelError } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (levelError) throw levelError;
    if (level.currentLevel === "aal2") {
      await establishAdminSession(session.access_token);
      window.location.assign("/admin");
      return;
    }

    const { data: factors, error: factorsError } = await supabase.auth.mfa.listFactors();
    if (factorsError) throw factorsError;
    setCode("");
    const verified = factors.totp[0];
    if (verified) { setStep({ kind: "code", factorId: verified.id }); return; }

    // Cadastros começados e não confirmados impedem um novo com o mesmo nome.
    for (const factor of factors.all) {
      if (factor.status !== "verified") await supabase.auth.mfa.unenroll({ factorId: factor.id });
    }
    const { data: enrolled, error: enrollError } = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: "Painel ADM", issuer: "Susanoo" });
    if (enrollError) throw enrollError;
    setStep({ kind: "enroll", factorId: enrolled.id, qrCode: enrolled.totp.qr_code, secret: enrolled.totp.secret });
  }, []);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    advance().catch(() => {
      setStep({ kind: "password" });
      setError("Não foi possível confirmar sua sessão. Entre novamente.");
    });
  }, [advance]);

  const run = async (action: () => Promise<void>, fallback: string) => {
    setLoading(true);
    setError(null);
    try {
      await action();
    } catch (failure) {
      setError(failure instanceof Error ? describeAuthError(failure.message, fallback) : fallback);
    } finally {
      setLoading(false);
    }
  };

  const submitPassword = (event: React.FormEvent) => {
    event.preventDefault();
    void run(async () => {
      const { data, error: signInError } = await supabase.auth.signInWithPassword({
        email: email.trim(), password, options: { captchaToken: await getToken() },
      });
      if (signInError) throw signInError;
      if (!isUserAdmin(data.user)) {
        await supabase.auth.signOut();
        throw new Error("not admin");
      }
      setPassword("");
      await advance();
    }, "E-mail ou senha incorretos, ou conta sem acesso administrativo.");
  };

  const submitCode = (event: React.FormEvent) => {
    event.preventDefault();
    if (step.kind !== "code" && step.kind !== "enroll") return;
    const { factorId } = step;
    void run(async () => {
      const { error: verifyError } = await supabase.auth.mfa.challengeAndVerify({ factorId, code });
      if (verifyError) { setCode(""); throw verifyError; }
      await advance();
    }, "Código incorreto. Confira se o relógio do celular está no horário automático e tente o código atual.");
  };

  const changeAccount = () => void run(async () => {
    await supabase.auth.signOut();
    setStep({ kind: "password" });
  }, "Não foi possível sair desta conta.");

  const copy = {
    checking: ["Painel administrativo", "Conferindo sua sessão."],
    password: ["Painel administrativo", "Acesso restrito à equipe da Susanoo."],
    enroll: ["Proteja o painel", "Leia o QR Code com um aplicativo autenticador, como o Google Authenticator, e digite o código que aparecer."],
    code: ["Verificação em duas etapas", "Digite o código que aparece agora no seu aplicativo autenticador."],
  }[step.kind];

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#080808] p-5 text-white">
      <div className="w-full max-w-[420px] rounded-3xl bg-white/[0.03] p-7 ring-1 ring-inset ring-white/10 sm:p-9">
        <ShieldCheck className="h-7 w-7 text-violet-400" aria-hidden="true" />
        <h1 className="mt-5 text-2xl font-bold tracking-[-0.03em]">{copy[0]}</h1>
        <p className="mt-2 text-sm leading-relaxed text-white/60">{copy[1]}</p>

        {error && <div className="mt-5"><AuthAlert tone="error">{error}</AuthAlert></div>}

        {step.kind === "checking" && <LoaderCircle className="mt-8 h-5 w-5 animate-spin text-white/50" aria-label="Carregando" />}

        {step.kind === "password" && (
          <form onSubmit={submitPassword} className="mt-7 flex flex-col gap-4">
            <div>
              <label htmlFor="admin-email" className={authLabelClass}>E-mail</label>
              <input id="admin-email" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} className={authInputClass} required />
            </div>
            <div>
              <label htmlFor="admin-password" className={authLabelClass}>Senha</label>
              <input id="admin-password" type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} className={authInputClass} required />
            </div>
            <AuthSubmitButton state={loading ? "loading" : "idle"} idleLabel="Continuar" loadingLabel="Entrando..." successLabel="Pronto" />
          </form>
        )}

        {(step.kind === "enroll" || step.kind === "code") && (
          <form onSubmit={submitCode} className="mt-7 flex flex-col gap-5">
            {step.kind === "enroll" && (
              <div>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={step.qrCode} alt="QR Code para cadastrar no aplicativo autenticador" className="mx-auto h-48 w-48 rounded-2xl bg-white p-3" />
                <p className="mt-4 text-xs leading-relaxed text-white/60">Sem câmera? Digite esta chave no aplicativo:</p>
                <p className="mt-1 select-all break-all font-mono text-xs text-white/85">{step.secret}</p>
              </div>
            )}
            <OtpInput value={code} onChange={setCode} length={CODE_LENGTH} disabled={loading} autoFocus />
            <AuthSubmitButton state={loading ? "loading" : "idle"} disabled={code.length < CODE_LENGTH} idleLabel={step.kind === "enroll" ? "Ativar e entrar" : "Entrar"} loadingLabel="Verificando..." successLabel="Pronto" />
            <button type="button" onClick={changeAccount} disabled={loading} className="text-sm text-white/60 transition-colors hover:text-white">Usar outra conta</button>
          </form>
        )}
        <div className="mt-4 empty:hidden">{captcha}</div>
      </div>
    </main>
  );
}
