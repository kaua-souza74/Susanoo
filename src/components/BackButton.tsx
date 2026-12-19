"use client";

import { ArrowLeft } from "lucide-react";
import { useRouter } from "next/navigation";

// O document.referrer não muda nas navegações do Next, então as trocas de rota são contadas aqui.
let lastPath: string | null = null;
let navigated = false;
export function trackRouteChange(pathname: string) {
  if (lastPath !== null && lastPath !== pathname) navigated = true;
  lastPath = pathname;
}

/** Volta para a página anterior do site; em acesso direto, vai para a home. */
export function BackButton({ className = "" }: { className?: string }) {
  const router = useRouter();
  return (
    <button
      type="button"
      onClick={() => (navigated ? router.back() : router.push("/"))}
      className={`group inline-flex h-10 w-fit cursor-pointer items-center gap-2 rounded-full border border-surface-border px-4 text-sm font-medium text-foreground/75 transition-[color,border-color,transform] duration-150 hover:border-foreground/30 hover:text-foreground active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${className}`}
    >
      <ArrowLeft className="h-4 w-4 transition-transform duration-150 group-hover:-translate-x-0.5" aria-hidden="true" />
      Voltar
    </button>
  );
}
