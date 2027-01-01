import Link from "next/link";
import { Children, isValidElement, type ReactNode } from "react";
import { BackButton } from "@/components/BackButton";
import { PublicFooter } from "@/components/home/PublicFooter";
import { LEGAL_OPERATOR } from "@/lib/legal-operator";
import { LegalToc, type TocItem } from "./LegalToc";
import { PrintButton } from "./PrintButton";

const documents = [
  ["Termos de serviço", "/termos"],
  ["Privacidade", "/privacidade"],
  ["Acordo de desenvolvedor", "/acordo-desenvolvedor"],
] as const;

type SectionProps = { title: string; children: ReactNode };

/** "1. Responsável" vira número, rótulo e âncora. */
function parseTitle(title: string) {
  const [, number = "", label = title] = /^(\d+)\.\s*(.+)$/.exec(title) ?? [];
  return { number, label, id: `secao-${number || encodeURIComponent(title)}` };
}

export function LegalDocument({ title, summary, updated, path, children }: {
  title: string;
  summary: string;
  updated: string;
  path: (typeof documents)[number][1];
  children: ReactNode;
}) {
  const items: TocItem[] = Children.toArray(children).flatMap((child) => {
    if (!isValidElement<SectionProps>(child)) return [];
    const { id, label } = parseTitle(child.props.title);
    return [{ id, label }];
  });

  return (
    <div className="min-h-screen bg-background text-foreground selection:bg-accent selection:text-white">
      <main className="mx-auto max-w-6xl px-5 pb-24 pt-24 md:px-8 md:pt-28">
        <BackButton />
        <header className="mt-10 border-b border-surface-border pb-10">
          <h1 className="max-w-4xl font-display text-4xl font-bold leading-[1] tracking-[-0.035em] text-balance md:text-6xl">{title}</h1>
          <p className="mt-5 max-w-2xl text-lg leading-relaxed text-foreground/70">{summary}</p>
          <p className="mt-5 text-sm text-foreground/65">Atualizado em {updated}</p>
          <nav aria-label="Documentos legais" className="mt-8 flex flex-wrap gap-2">
            {documents.map(([label, href]) => (
              <Link key={href} href={href} aria-current={href === path ? "page" : undefined} className="inline-flex h-10 items-center rounded-full border border-surface-border px-4 text-sm font-medium text-foreground/75 transition-colors duration-150 hover:border-foreground/30 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent aria-[current=page]:border-foreground aria-[current=page]:bg-foreground aria-[current=page]:text-background">
                {label}
              </Link>
            ))}
            <PrintButton />
          </nav>
        </header>
        <div className="mt-10 grid grid-cols-1 gap-10 lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-16">
          <aside><LegalToc items={items} /></aside>
          <article className="max-w-[68ch]">
            <div className="space-y-14 text-base leading-[1.75] text-foreground/75">{children}</div>
          </article>
        </div>
      </main>
      <PublicFooter />
    </div>
  );
}

export function LegalSection({ title, children }: SectionProps) {
  const { number, label, id } = parseTitle(title);
  return (
    <section id={id} className="scroll-mt-24 space-y-4 [&_strong]:font-semibold [&_strong]:text-foreground">
      <h2 className="font-display text-2xl font-bold leading-tight tracking-[-0.02em] text-foreground md:text-3xl">
        {number ? `${number}. ` : ""}{label}
      </h2>
      {children}
    </section>
  );
}

/** Quem opera a Susanoo, com o CPF quando ele estiver configurado. */
export function LegalOperator() {
  return <strong>{LEGAL_OPERATOR.name}{LEGAL_OPERATOR.cpf ? <>, CPF <span className="whitespace-nowrap">{LEGAL_OPERATOR.cpf}</span></> : null}</strong>;
}

/** Endereço e e-mail do responsável, quando configurados, e o canal que sempre existe: o chat. */
export function LegalContact() {
  const { address, email } = LEGAL_OPERATOR;
  return (
    <>
      {address ? <>Endereço: <strong>{address}</strong>. </> : null}
      Fale com a gente pelo <Link href="/chat" className="font-semibold text-foreground underline underline-offset-4">chat de suporte</Link>
      {email ? <> ou pelo e-mail <a href={`mailto:${email}`} className="font-semibold text-foreground underline underline-offset-4">{email}</a></> : null}.
    </>
  );
}
