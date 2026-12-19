// Para onde levar a pessoa depois de entrar ou criar a conta. Vale só para esta aba.
const KEY = "susanoo_after_auth";
const ALLOWED = ["/dashboard/checkout", "/chat", "/marketplace?customRequest=1"] as const;
export type PostAuthPath = (typeof ALLOWED)[number];

export function rememberPostAuthPath(path: PostAuthPath) {
  try { sessionStorage.setItem(KEY, path); } catch { /* Sem armazenamento, o login segue o destino padrão. */ }
}

/** Lê e apaga o destino guardado. Só aceita caminhos da lista, nunca uma URL qualquer. */
export function takePostAuthPath(): PostAuthPath | null {
  try {
    const saved = sessionStorage.getItem(KEY);
    sessionStorage.removeItem(KEY);
    return ALLOWED.find((path) => path === saved) ?? null;
  } catch {
    return null;
  }
}
