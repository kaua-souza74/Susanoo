"use client";

import { Printer } from "lucide-react";

/** O contrato precisa poder ser guardado por quem aceita (Decreto 7.962/2013, art. 4º). */
export function PrintButton() {
  return (
    <button type="button" onClick={() => window.print()} className="inline-flex h-10 items-center gap-2 rounded-full border border-surface-border px-4 text-sm font-medium text-foreground/75 transition-colors duration-150 hover:border-foreground/30 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
      <Printer className="h-4 w-4" aria-hidden="true" /> Salvar ou imprimir
    </button>
  );
}
