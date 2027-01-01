import Link from "next/link";
import { Wordmark } from "@/components/wordmark";
import { INSTAGRAM } from "@/lib/instagram";

const LINKS = [
  ["Quem somos", "/quem-somos"],
  ["Como funciona", "/tutorial"],
  ["Modelos de site", "/modelos"],
  ["Planos mensais", "/planos"],
  ["Para desenvolvedores", "/sou-desenvolvedor"],
  ["Dúvidas", "/faq"],
  ["Privacidade", "/privacidade"],
  ["Termos de serviço", "/termos"],
  ["Acordo de desenvolvedor", "/acordo-desenvolvedor"],
] as const;

export function PublicFooter() {
  return (
    <footer className="border-t border-surface-border bg-background px-5 py-12 md:px-8">
      <div className="mx-auto flex max-w-7xl flex-col justify-between gap-8 text-sm text-foreground/70 md:flex-row">
        <div>
          <Wordmark className="h-3.5" />
          <p className="mt-5">© {new Date().getFullYear()} Susanoo Operações Digitais</p>
        </div>
        <nav aria-label="Links do rodapé" className="flex max-w-xl flex-wrap gap-x-6 gap-y-3 md:justify-end">
          {LINKS.map(([label, href]) => <Link key={href} href={href} className="transition-colors duration-150 hover:text-foreground">{label}</Link>)}
          <a href={INSTAGRAM.url} target="_blank" rel="noopener noreferrer" className="transition-colors duration-150 hover:text-foreground">Instagram</a>
        </nav>
      </div>
    </footer>
  );
}
