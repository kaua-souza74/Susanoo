import type { ErrorEvent } from "@sentry/nextjs";

// Só erros: sem gravação de sessão, sem rastreio de desempenho e sem dados pessoais.
export const SENTRY_DSN = process.env.NEXT_PUBLIC_SENTRY_DSN || "";

const EMAIL = /[\w.+-]+@[\w-]+\.[\w.-]+/g;
const LONG_NUMBER = /\d[\d\s().\-/]{7,}\d/g;

function scrub(text: string | undefined) {
  return text?.replace(EMAIL, "[e-mail]").replace(LONG_NUMBER, "[número]");
}

function stripQuery(url: string | undefined) {
  if (!url) return url;
  const index = url.search(/[?#]/);
  return index === -1 ? url : url.slice(0, index);
}

export function scrubEvent(event: ErrorEvent): ErrorEvent {
  delete event.user;
  delete event.server_name;
  if (event.request) {
    event.request = { url: stripQuery(event.request.url), method: event.request.method };
  }
  const nextContext = event.contexts?.nextjs as { request_path?: unknown } | undefined;
  if (nextContext && typeof nextContext.request_path === "string") nextContext.request_path = stripQuery(nextContext.request_path);
  if (event.transaction) event.transaction = stripQuery(event.transaction);
  if (event.message) event.message = scrub(event.message);
  for (const value of event.exception?.values ?? []) value.value = scrub(value.value);
  event.breadcrumbs = event.breadcrumbs
    ?.filter((crumb) => crumb.category !== "console" && crumb.category !== "ui.input")
    .map((crumb) => ({
      ...crumb,
      message: scrub(crumb.message),
      data: crumb.data?.url ? { ...crumb.data, url: stripQuery(String(crumb.data.url)) } : undefined,
    }));
  return event;
}

export const sharedSentryOptions = {
  dsn: SENTRY_DSN,
  enabled: Boolean(SENTRY_DSN) && process.env.NODE_ENV === "production",
  environment: process.env.VERCEL_ENV || process.env.NEXT_PUBLIC_VERCEL_ENV || "production",
  // Sentry 11 coleta por padrão usuário, IP, cookies, cabeçalhos, corpos, parâmetros e variáveis.
  // Sem tracesSampleRate o rastreio de desempenho fica desligado.
  dataCollection: {
    userInfo: false,
    cookies: false,
    httpHeaders: false,
    httpBodies: [],
    urlQueryParams: false,
    graphQL: { document: false, variables: false },
    genAI: { inputs: false, outputs: false },
    mcp: { inputs: false, outputs: false },
    databaseQueryData: false,
    queues: false,
    stackFrameVariables: false,
    frameContextLines: 0,
  },
  beforeSend: scrubEvent,
};
