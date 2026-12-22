import * as Sentry from "@sentry/nextjs";
import { sharedSentryOptions } from "@/lib/monitoring/sentry-options";
import { createReadOnlyDevFetch, evaluateReadOnlyDevRequest, READ_ONLY_BLOCK_MESSAGE } from "@/lib/dev-read-only-policy.mjs";

const readOnlyDevelopment =
  process.env.NODE_ENV === "development" &&
  process.env.NEXT_PUBLIC_SUSANOO_DEV_READ_ONLY === "true";

if (readOnlyDevelopment && typeof window !== "undefined") {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const appOrigin = window.location.origin;
  const originalFetch = window.fetch.bind(window);

  window.fetch = createReadOnlyDevFetch(originalFetch, () => ({
    baseUrl: appOrigin,
    supabaseUrl,
    server: false,
    enabled: true,
    allowBusinessWrites: process.env.NEXT_PUBLIC_SUSANOO_DEV_BUSINESS_WRITES === "true",
  }));

  const xhrState = new WeakMap<XMLHttpRequest, { method: string; url: string }>();
  const xhrPrototype = XMLHttpRequest.prototype as unknown as {
    open: (...args: unknown[]) => void;
    send: (...args: unknown[]) => void;
  };
  const originalOpen = xhrPrototype.open;
  const originalSend = xhrPrototype.send;

  xhrPrototype.open = function guardedOpen(...args: unknown[]) {
    const method = String(args[0] || "GET").toUpperCase();
    const url = String(args[1] || "");
    xhrState.set(this as unknown as XMLHttpRequest, { method, url });
    return Reflect.apply(originalOpen, this, args);
  };

  xhrPrototype.send = function guardedSend(...args: unknown[]) {
    const request = xhrState.get(this as unknown as XMLHttpRequest);
    const decision = evaluateReadOnlyDevRequest({
      input: request?.url || "",
      init: { method: request?.method || "GET" },
      baseUrl: appOrigin,
      supabaseUrl,
      server: false,
      enabled: true,
      allowBusinessWrites: process.env.NEXT_PUBLIC_SUSANOO_DEV_BUSINESS_WRITES === "true",
    });
    if (!decision.allowed) {
      queueMicrotask(() => {
        const xhr = this as unknown as XMLHttpRequest;
        xhr.dispatchEvent(new ProgressEvent("error"));
        xhr.dispatchEvent(new ProgressEvent("loadend"));
      });
      console.warn(READ_ONLY_BLOCK_MESSAGE);
      return;
    }
    return Reflect.apply(originalSend, this, args);
  };
}

Sentry.init(sharedSentryOptions);

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
