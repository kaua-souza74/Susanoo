"use client";

import { useCallback, useEffect, useRef } from "react";

const SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
const SCRIPT_URL = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
const TOKEN_TIMEOUT_MS = 30_000;

type Turnstile = {
  render: (element: HTMLElement, options: Record<string, unknown>) => string;
  reset: (id: string) => void;
  remove: (id: string) => void;
};
declare global {
  interface Window { turnstile?: Turnstile }
}

let scriptPromise: Promise<void> | null = null;
function loadScript(): Promise<void> {
  if (window.turnstile) return Promise.resolve();
  scriptPromise ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SCRIPT_URL;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => { scriptPromise = null; script.remove(); reject(new Error("captcha indisponível")); };
    document.head.appendChild(script);
  });
  return scriptPromise;
}

/**
 * Cloudflare Turnstile para as telas de acesso. Sem NEXT_PUBLIC_TURNSTILE_SITE_KEY não faz nada.
 * Cada token vale uma vez: `getToken` entrega o atual e já prepara o próximo.
 */
export function useCaptcha() {
  const container = useRef<HTMLDivElement | null>(null);
  const widgetId = useRef<string | null>(null);
  const token = useRef<string | null>(null);
  const waiting = useRef<((value: string | undefined) => void) | null>(null);

  useEffect(() => {
    if (!SITE_KEY) return;
    let active = true;
    const deliver = (value: string | null) => {
      token.current = value;
      if (value && waiting.current) { waiting.current(value); }
    };
    loadScript().then(() => {
      if (!active || !container.current || !window.turnstile || widgetId.current) return;
      widgetId.current = window.turnstile.render(container.current, {
        sitekey: SITE_KEY,
        theme: "dark",
        language: "pt-br",
        appearance: "interaction-only",
        callback: (value: string) => deliver(value),
        "expired-callback": () => deliver(null),
        "error-callback": () => deliver(null),
      });
    }).catch(() => undefined);
    return () => {
      active = false;
      if (widgetId.current) window.turnstile?.remove(widgetId.current);
      widgetId.current = null;
    };
  }, []);

  const getToken = useCallback(async (): Promise<string | undefined> => {
    if (!SITE_KEY) return undefined;
    const value = token.current ?? await new Promise<string | undefined>((resolve) => {
      const timer = window.setTimeout(() => { waiting.current = null; resolve(undefined); }, TOKEN_TIMEOUT_MS);
      waiting.current = (next) => { window.clearTimeout(timer); waiting.current = null; resolve(next); };
    });
    token.current = null;
    if (widgetId.current) window.turnstile?.reset(widgetId.current);
    return value;
  }, []);

  return { getToken, captcha: SITE_KEY ? <div ref={container} className="flex justify-center empty:hidden" /> : null };
}
