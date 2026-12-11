import Link from "next/link";
import type { ReactNode } from "react";

const documents = [
  ["Privacidade", "/privacidade"],
  ["Termos de serviço", "/termos"],
  ["Acordo de desenvolvedor", "/acordo-desenvolvedor"],
] as const;

export function LegalDocument({
  title,
  summary,
  children,
}: {
  title: string;
  summary: string;
  children: ReactNode;
}) {
  return (
    <main className="min-h-screen bg-background px-4 py-12 text-foreground sm:px-6 sm:py-16">
      <article className="mx-auto max-w-4xl rounded-3xl border border-surface-border bg-surface p-6 shadow-2xl sm:p-10 lg:p-14">
        <Link href="/" className="text-sm font-bold text-accent hover:underline">← Voltar para Susanoo</Link>
        <p className="mt-8 inline-flex rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1 text-xs font-black uppercase tracking-wider text-amber-700 dark:text-amber-300">
          Minuta para revisão jurídica
        </p>
        <h1 className="mt-4 text-3xl font-black tracking-tight sm:text-5xl">{title}</h1>
        <p className="mt-4 max-w-3xl text-base leading-relaxed text-foreground/65">{summary}</p>
        <div className="mt-8 rounded-2xl border border-amber-500/25 bg-amber-500/5 p-4 text-sm leading-relaxed text-foreground/75">
          Este texto ainda precisa dos dados completos do responsável pela plataforma e de revisão jurídica antes de ser tratado como versão definitiva.
        </div>
        <div className="legal-copy mt-10 space-y-8 text-sm leading-7 text-foreground/75 sm:text-base">
          {children}
        </div>
        <nav aria-label="Outros documentos legais" className="mt-12 flex flex-wrap gap-x-6 gap-y-3 border-t border-surface-border pt-6 text-sm font-bold">
          {documents.map(([label, href]) => (
            <Link key={href} href={href} className="text-accent hover:underline">{label}</Link>
          ))}
        </nav>
      </article>
    </main>
  );
}

export function LegalSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="text-xl font-black tracking-tight text-foreground sm:text-2xl">{title}</h2>
      {children}
    </section>
  );
}

