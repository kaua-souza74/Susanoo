import type { Metadata } from "next";
import Link from "next/link";
import { BackButton } from "@/components/BackButton";
import { PublicFooter } from "@/components/home/PublicFooter";
import { INSTAGRAM } from "@/lib/instagram";

export const metadata: Metadata = {
  title: "Quem somos | Susanoo",
  description: "Conheça as pessoas que cuidam da Susanoo: produto, vendas, marketing e design.",
  alternates: { canonical: "/quem-somos" },
};

const TEAM = [
  { name: "Kauã", role: "Produto", text: "Cuida da plataforma, do pedido até a entrega do site." },
  { name: "Davi", role: "Vendas", text: "Conversa com quem quer um site e ajuda a escolher o caminho certo." },
  { name: "Vinicius", role: "Marketing", text: "Cuida de como a Susanoo se apresenta e chega até as pessoas." },
  { name: "Lucas", role: "Design", text: "Cuida do visual da Susanoo e de como ela funciona na tela." },
] as const;

const link = "font-semibold underline decoration-2 underline-offset-8";

export default function AboutPage() {
  return (
    <main className="min-h-screen bg-background text-foreground selection:bg-accent selection:text-white">
      <div className="mx-auto max-w-7xl px-5 pb-28 pt-24 md:px-8 md:pt-28">
        <BackButton />
        <h1 className="mt-10 max-w-4xl font-display text-5xl font-bold leading-[0.96] tracking-[-0.04em] text-balance md:text-8xl">Tem gente de verdade aqui.</h1>
        <p className="mt-6 max-w-xl text-lg leading-relaxed text-foreground/70">A Susanoo é feita por quatro pessoas. São elas que respondem no chat de suporte e acompanham os pedidos.</p>
        <ul className="mt-16 border-t border-surface-border md:mt-24">
          {TEAM.map(({ name, role, text }) => (
            <li key={name} className="grid gap-x-8 gap-y-2 border-b border-surface-border py-8 md:grid-cols-[1fr_0.45fr_1fr] md:items-baseline md:py-10">
              <h2 className="font-display text-4xl font-bold tracking-[-0.03em] md:text-6xl">{name}</h2>
              <p className="font-semibold">{role}</p>
              <p className="max-w-md leading-relaxed text-foreground/70">{text}</p>
            </li>
          ))}
        </ul>
        <section className="mt-24 grid gap-6 lg:grid-cols-[0.45fr_1fr]">
          <h2 className="font-display text-3xl font-bold tracking-[-0.03em] md:text-4xl">Fale com a gente</h2>
          <div>
            <p className="max-w-xl text-lg leading-relaxed text-foreground/70">Combine compras e pagamentos sempre pelo site. No Instagram, nossa conta oficial é {INSTAGRAM.handle}.</p>
            <div className="mt-6 flex flex-wrap gap-x-8 gap-y-4">
              <Link href="/chat" className={link}>Abrir o chat de suporte</Link>
              <a href={INSTAGRAM.url} target="_blank" rel="noopener noreferrer" className={link}>Ver o Instagram</a>
            </div>
          </div>
        </section>
      </div>
      <PublicFooter />
    </main>
  );
}
