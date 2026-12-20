"use client";

import { useEffect } from "react";
import { RotateCcw } from "lucide-react";

/** Aviso de falha inesperada. O menu em volta continua funcionando. */
export function ErrorView({ error, retry, homeHref = "/" }: { error: unknown; retry: () => void; homeHref?: string }) {
  useEffect(() => { console.error(error); }, [error]);
  const digest = typeof error === "object" && error !== null && "digest" in error ? String(error.digest) : null;

  return (
    <main role="alert" className="flex min-h-[60vh] w-full flex-1 items-center justify-center bg-background px-6 py-16 text-foreground">
      <div className="w-full max-w-md">
        <h1 className="text-2xl font-semibold tracking-[-0.02em]">Esta página não carregou</h1>
        <p className="mt-2 text-sm leading-relaxed text-foreground/70">
          Foi uma falha nossa. Tente de novo. Se você estava pagando, confira Minhas Compras antes de repetir o pagamento.
        </p>
        <div className="mt-6 flex flex-wrap gap-2">
          <button type="button" onClick={() => retry()} className="inline-flex h-10 items-center gap-2 rounded-lg bg-foreground px-4 text-sm font-medium text-background transition-opacity hover:opacity-90">
            <RotateCcw className="h-4 w-4" aria-hidden="true" /> Tentar de novo
          </button>
          {/* Navegação completa: descarta o estado que causou a falha. */}
          <a href={homeHref} className="inline-flex h-10 items-center rounded-lg px-4 text-sm ring-1 ring-surface-border transition-colors hover:bg-foreground/5">Voltar ao início</a>
        </div>
        {digest && <p className="mt-6 text-xs text-foreground/55">Código do erro: <span className="font-mono">{digest}</span></p>}
      </div>
    </main>
  );
}
