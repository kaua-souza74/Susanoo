import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { SiteNavbar } from "@/components/SiteNavbar";
import { listPublicTemplates, SITE_URL } from "@/lib/public-catalog";

export const metadata: Metadata = {
  title: "Modelos de site | Susanoo",
  description: "Modelos de site prontos para personalizar. Escolha um, ajuste do seu jeito e coloque no ar.",
  alternates: { canonical: `${SITE_URL}/modelos` },
};

const fromStorage = (src: string) => /^https:\/\/[a-z0-9-]+\.supabase\.co\/storage\/v1\/object\/public\//i.test(src);
const brl = (value: number) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** Vitrine pública: lida no servidor com a chave pública, sem sessão de ninguém. */
export default async function ModelosPage() {
  const templates = await listPublicTemplates();
  return (
    <>
      <SiteNavbar always />
      <main className="min-h-screen bg-background px-4 pb-24 pt-24 text-foreground sm:px-8">
        <div className="mx-auto w-full max-w-6xl">
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Modelos de site</h1>
          <p className="mt-2 max-w-xl text-sm text-foreground/65">Escolha um modelo pronto, personalize do seu jeito e coloque no ar.</p>
          {templates.length === 0 ? (
            <p className="mt-16 text-center text-sm text-foreground/55">Nenhum modelo publicado ainda. Volte em breve.</p>
          ) : (
            <ul className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {templates.map((template) => {
                const cover = template.covers[0];
                return (
                  <li key={template.id}>
                    <Link href={`/modelos/${template.id}`} className="group block rounded-2xl border border-surface-border bg-foreground/[0.02] p-2 transition-colors duration-150 hover:bg-foreground/[0.05] focus-visible:outline-2 focus-visible:outline-accent">
                      <div className="relative aspect-[16/10] overflow-hidden rounded-xl bg-foreground/[0.04]">
                        {cover ? (
                          <Image src={cover} unoptimized={!fromStorage(cover)} alt="" fill sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw" className="object-cover object-top" />
                        ) : (
                          <span className="flex h-full items-center justify-center text-xs text-foreground/45">Sem prévia</span>
                        )}
                      </div>
                      <div className="flex items-baseline justify-between gap-3 px-2 pb-1 pt-3">
                        <h2 className="truncate text-sm font-medium">{template.name}</h2>
                        <span className="shrink-0 text-sm text-foreground/70">{template.price ? brl(template.price) : "Sob consulta"}</span>
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </main>
    </>
  );
}
