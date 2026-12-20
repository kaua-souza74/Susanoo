"use client";

import "./globals.css";
import { ErrorView } from "@/components/ui/error-view";

/** Falha no layout raiz: precisa trazer o próprio html e body. */
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="pt-BR" className="dark">
      <body className="flex min-h-screen flex-col bg-background text-foreground antialiased">
        <title>Erro | Susanoo</title>
        <ErrorView error={error} retry={retry} />
      </body>
    </html>
  );
}
