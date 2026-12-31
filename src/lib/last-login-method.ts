import { useSyncExternalStore } from "react";

// Guarda só a forma de entrar usada neste navegador. Nunca o e-mail ou outro dado da conta.
export const LOGIN_METHODS = ["google", "github", "password", "code"] as const;
export type LastLoginMethod = (typeof LOGIN_METHODS)[number];

const KEY = "susanoo_last_login_method";
const PENDING_KEY = "susanoo_pending_login_method";
const parse = (value: string | null) => LOGIN_METHODS.find((method) => method === value) ?? null;

export function saveLastLoginMethod(method: LastLoginMethod) {
  try { localStorage.setItem(KEY, method); } catch { /* Sem armazenamento, o aviso só não aparece. */ }
}

export function readLastLoginMethod(): LastLoginMethod | null {
  try { return parse(localStorage.getItem(KEY)); } catch { return null; }
}

/** O login social sai do site: fica pendente nesta aba até a volta confirmar a sessão. */
export function markPendingLoginMethod(method: "google" | "github") {
  try { sessionStorage.setItem(PENDING_KEY, method); } catch { /* Idem. */ }
}

/** Chamar só com a sessão confirmada. */
export function confirmPendingLoginMethod() {
  try {
    const pending = parse(sessionStorage.getItem(PENDING_KEY));
    sessionStorage.removeItem(PENDING_KEY);
    if (pending) saveLastLoginMethod(pending);
  } catch { /* Idem. */ }
}

const subscribe = (onChange: () => void) => {
  window.addEventListener("storage", onChange);
  return () => window.removeEventListener("storage", onChange);
};

export function useLastLoginMethod(): LastLoginMethod | null {
  return useSyncExternalStore(subscribe, readLastLoginMethod, () => null);
}
