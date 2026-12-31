"use client";

import { useRef, type ClipboardEvent, type KeyboardEvent, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { AlertCircle, CheckCircle2, LoaderCircle } from "lucide-react";

export const authInputClass =
  "h-12 w-full rounded-2xl bg-white/[0.045] px-4 text-sm font-medium text-white ring-1 ring-inset ring-white/10 outline-none transition-[box-shadow,background-color] placeholder:text-white/25 hover:ring-white/20 focus:bg-white/[0.06] focus:ring-2 focus:ring-violet-500 disabled:opacity-60";

export const authLabelClass = "mb-2 block text-xs font-bold text-white/65";

export function AuthAlert({ tone, children }: { tone: "error" | "success" | "info"; children: ReactNode }) {
  const styles = {
    error: "bg-red-500/10 text-red-300 ring-red-500/20",
    success: "bg-emerald-500/10 text-emerald-300 ring-emerald-500/20",
    info: "bg-violet-500/10 text-violet-200 ring-violet-500/20",
  }[tone];
  const Icon = tone === "error" ? AlertCircle : CheckCircle2;
  return (
    <motion.div
      initial={{ opacity: 0, y: -4 }}
      animate={{ opacity: 1, y: 0 }}
      role={tone === "error" ? "alert" : "status"}
      aria-live="polite"
      className={`flex items-start gap-3 rounded-2xl px-4 py-3 text-sm ring-1 ${styles}`}
    >
      <Icon className="mt-0.5 h-4 w-4 shrink-0" />
      <span>{children}</span>
    </motion.div>
  );
}

/** Etiqueta na borda da forma de entrar usada da última vez neste navegador. O botão precisa ser `relative`. */
export function LastUsedBadge() {
  return (
    <span className="pointer-events-none absolute -top-3.5 right-2 z-10 whitespace-nowrap rounded-full bg-violet-600 px-2 py-0.5 text-[10px] font-bold leading-4 text-white">
      Usado por último
    </span>
  );
}

export type SubmitState = "idle" | "loading" | "success";

export function AuthSubmitButton({
  state,
  disabled,
  idleLabel,
  loadingLabel,
  successLabel,
}: {
  state: SubmitState;
  disabled?: boolean;
  idleLabel: string;
  loadingLabel: string;
  successLabel: string;
}) {
  const label =
    state === "loading" ? (
      <><LoaderCircle className="h-4 w-4 animate-spin" /> {loadingLabel}</>
    ) : state === "success" ? (
      <><CheckCircle2 className="h-4 w-4" /> {successLabel}</>
    ) : (
      idleLabel
    );
  return (
    <button
      type="submit"
      disabled={disabled || state !== "idle"}
      aria-busy={state === "loading"}
      className={`relative flex h-12 w-full items-center justify-center overflow-hidden rounded-2xl px-5 text-sm font-black text-white transition-[background-color,transform,opacity] duration-200 active:scale-[0.985] disabled:pointer-events-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-[#080808] ${
        state === "success"
          ? "bg-emerald-500 focus-visible:ring-emerald-400"
          : "bg-violet-600 shadow-[0_10px_30px_-8px_rgba(124,58,237,0.55)] hover:bg-violet-500 focus-visible:ring-violet-400 disabled:opacity-60"
      } ${state !== "idle" ? "!opacity-100" : ""}`}
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={state}
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          transition={{ duration: 0.15 }}
          className="inline-flex items-center gap-2"
        >
          {label}
        </motion.span>
      </AnimatePresence>
    </button>
  );
}

/** Campo de código numérico (OTP) com uma caixa por dígito, colar e navegação por teclado. */
export function OtpInput({
  value,
  onChange,
  length = 6,
  disabled,
  autoFocus,
}: {
  value: string;
  onChange: (value: string) => void;
  length?: number;
  disabled?: boolean;
  autoFocus?: boolean;
}) {
  const refs = useRef<Array<HTMLInputElement | null>>([]);
  const digits = Array.from({ length }, (_, index) => value[index] ?? "");

  const setAt = (index: number, digit: string) => {
    const next = digits.slice();
    next[index] = digit;
    onChange(next.join("").slice(0, length));
  };

  const handleKey = (index: number, event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Backspace" && !digits[index] && index > 0) {
      refs.current[index - 1]?.focus();
      setAt(index - 1, "");
      event.preventDefault();
    } else if (event.key === "ArrowLeft" && index > 0) {
      refs.current[index - 1]?.focus();
    } else if (event.key === "ArrowRight" && index < length - 1) {
      refs.current[index + 1]?.focus();
    }
  };

  const handlePaste = (event: ClipboardEvent<HTMLInputElement>) => {
    const pasted = event.clipboardData.getData("text").replace(/\D/g, "").slice(0, length);
    if (!pasted) return;
    event.preventDefault();
    onChange(pasted);
    refs.current[Math.min(pasted.length, length - 1)]?.focus();
  };

  return (
    <div className="flex justify-between gap-2" role="group" aria-label="Código de verificação">
      {digits.map((digit, index) => (
        <input
          key={index}
          ref={(element) => { refs.current[index] = element; }}
          inputMode="numeric"
          autoComplete={index === 0 ? "one-time-code" : "off"}
          aria-label={`Dígito ${index + 1}`}
          maxLength={1}
          autoFocus={autoFocus && index === 0}
          disabled={disabled}
          value={digit}
          onPaste={handlePaste}
          onKeyDown={(event) => handleKey(index, event)}
          onChange={(event) => {
            const typed = event.target.value.replace(/\D/g, "").slice(-1);
            setAt(index, typed);
            if (typed && index < length - 1) refs.current[index + 1]?.focus();
          }}
          className="h-14 w-full min-w-0 rounded-2xl bg-white/[0.045] text-center text-xl font-black tabular-nums text-white ring-1 ring-inset ring-white/10 outline-none transition-[box-shadow,background-color] focus:bg-white/[0.06] focus:ring-2 focus:ring-violet-500 disabled:opacity-60"
        />
      ))}
    </div>
  );
}

export function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4">
      <path fill="#4285F4" d="M23.5 12.27c0-.82-.07-1.6-.2-2.36H12v4.47h6.45a5.5 5.5 0 0 1-2.39 3.62v3h3.87c2.26-2.09 3.57-5.17 3.57-8.73Z" />
      <path fill="#34A853" d="M12 24c3.24 0 5.95-1.07 7.93-2.9l-3.87-3c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.71-4.95H1.3v3.1A12 12 0 0 0 12 24Z" />
      <path fill="#FBBC05" d="M5.29 14.3a7.2 7.2 0 0 1 0-4.6V6.6H1.3a12 12 0 0 0 0 10.8l3.99-3.1Z" />
      <path fill="#EA4335" d="M12 4.75c1.76 0 3.34.6 4.58 1.8l3.43-3.43A11.5 11.5 0 0 0 12 0 12 12 0 0 0 1.3 6.6l3.99 3.1C6.23 6.86 8.88 4.75 12 4.75Z" />
    </svg>
  );
}

export function GitHubIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4 fill-current">
      <path d="M12 0C5.37 0 0 5.37 0 12c0 5.3 3.44 9.8 8.21 11.39.6.11.82-.26.82-.58v-2.04c-3.34.72-4.04-1.61-4.04-1.61-.55-1.39-1.34-1.76-1.34-1.76-1.09-.74.08-.73.08-.73 1.21.08 1.84 1.24 1.84 1.24 1.07 1.84 2.81 1.31 3.5 1 .11-.78.42-1.31.76-1.61-2.67-.3-5.47-1.33-5.47-5.93 0-1.31.47-2.38 1.24-3.22-.14-.3-.54-1.52.1-3.18 0 0 1.01-.32 3.3 1.23A11.5 11.5 0 0 1 12 6.8c1.02.01 2.04.14 3 .4 2.28-1.55 3.29-1.23 3.29-1.23.64 1.66.24 2.88.12 3.18.76.84 1.23 1.91 1.23 3.22 0 4.61-2.81 5.63-5.48 5.93.42.36.81 1.1.81 2.22v3.29c0 .32.21.69.83.57A12 12 0 0 0 12 0Z" />
    </svg>
  );
}

/** Mensagens de erro do Supabase Auth traduzidas para o usuário. */
export function describeAuthError(message: string | undefined, fallback: string): string {
  const text = (message ?? "").toLowerCase();
  if (text.includes("rate limit") || text.includes("security purposes") || text.includes("too many")) {
    return "Muitas tentativas em pouco tempo. Aguarde um minuto e tente de novo.";
  }
  if (text.includes("expired") || (text.includes("invalid") && text.includes("token"))) {
    return "Código inválido ou expirado. Peça um novo código.";
  }
  if (text.includes("captcha")) return "Não conseguimos confirmar que você não é um robô. Recarregue a página e tente de novo.";
  if (text.includes("signups not allowed") || text.includes("user not found")) {
    return "Não encontramos uma conta com este e-mail.";
  }
  if (text.includes("should be different")) return "A nova senha precisa ser diferente da atual.";
  if (text.includes("password should be")) return "A senha precisa ter pelo menos 8 caracteres.";
  if (text.includes("email not confirmed")) return "Confirme seu e-mail antes de entrar. Verifique sua caixa de entrada.";
  return fallback;
}
