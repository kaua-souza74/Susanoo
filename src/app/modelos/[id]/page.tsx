import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ExternalLink, ShoppingCart } from "lucide-react";
import { getPublicTemplate, SITE_URL } from "@/lib/public-catalog";

type Props = { params: Promise<{ id: string }> };

const fromStorage = (src: string) => /^https:\/\/[a-z0-9-]+\.supabase\.co\/storage\/v1\/object\/public\//i.test(src);
const brl = (value: number) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const summary = (text: string | null) => (text ?? "").replace(/\s+/g, " ").trim().slice(0, 155);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const template = await getPublicTemplate((await params).id);
  if (!template) return { title: "Modelo não encontrado | Susanoo", robots: { index: false } };
  const description = summary(template.description) || `Modelo de site ${template.name}, pronto para personalizar na Susanoo.`;
  const url = `${SITE_URL}/modelos/${template.id}`;
  return {
    title: `${template.name} | Modelos de site Susanoo`,
    description,
    alternates: { canonical: url },
    openGraph: { title: template.name, description, url, type: "website", images: template.covers.slice(0, 1) },
  };
}

export default async function TemplatePage({ params }: Props) {
  const template = await getPublicTemplate((await params).id);
  if (!template) notFound();
  const [cover, ...gallery] = template.covers;
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: template.name,
    description: summary(template.description) || undefined,
    image: template.covers,
    url: `${SITE_URL}/modelos/${template.id}`,
    ...(template.price ? { offers: { "@type": "Offer", price: template.price.toFixed(2), priceCurrency: "BRL", availability: "https://schema.org/InStock" } } : {}),
  };

  return (
    <main className="min-h-screen bg-background px-4 pb-24 pt-8 text-foreground sm:px-8">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <div className="mx-auto w-full max-w-5xl">
        <Link href="/marketplace" className="inline-flex items-center gap-1.5 text-sm text-foreground/60 transition-colors hover:text-foreground">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Todos os modelos
        </Link>

        <div className="mt-6 grid gap-8 md:grid-cols-[1.4fr_1fr]">
          <div className="space-y-3">
            {cover ? (
              <div className="relative aspect-[16/10] overflow-hidden rounded-2xl border border-surface-border bg-foreground/[0.03]">
                <Image src={cover} unoptimized={!fromStorage(cover)} alt={`Prévia do modelo ${template.name}`} fill priority sizes="(min-width: 768px) 60vw, 100vw" className="object-cover object-top" />
              </div>
            ) : (
              <div className="flex aspect-[16/10] items-center justify-center rounded-2xl border border-dashed border-surface-border text-sm text-foreground/50">Sem imagem de prévia</div>
            )}
            {gallery.length > 0 && (
              <div className="grid grid-cols-3 gap-3">
                {gallery.map((src, index) => (
                  <div key={src} className="relative aspect-[16/10] overflow-hidden rounded-xl border border-surface-border bg-foreground/[0.03]">
                    <Image src={src} unoptimized={!fromStorage(src)} alt={`${template.name}, imagem ${index + 2}`} fill sizes="(min-width: 768px) 20vw, 33vw" className="object-cover object-top" />
                  </div>
                ))}
              </div>
            )}
          </div>

          <div>
            <h1 className="text-3xl font-semibold tracking-tight">{template.name}</h1>
            <p className="mt-3 text-2xl font-medium">{template.price ? brl(template.price) : "Preço sob consulta"}</p>
            {template.tags.length > 0 && (
              <ul className="mt-4 flex flex-wrap gap-2" aria-label="Categorias">
                {template.tags.map((tag) => <li key={tag} className="rounded-full bg-foreground/[0.06] px-2.5 py-1 text-xs text-foreground/70">{tag}</li>)}
              </ul>
            )}
            {template.description && <p className="mt-6 whitespace-pre-line text-sm leading-relaxed text-foreground/75">{template.description}</p>}
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href={`/marketplace?productId=${encodeURIComponent(template.id)}`} className="inline-flex h-11 items-center gap-2 rounded-xl bg-foreground px-5 text-sm font-medium text-background transition-opacity hover:opacity-90">
                <ShoppingCart className="h-4 w-4" aria-hidden="true" /> Comprar no Marketplace
              </Link>
              {template.demoUrl && (
                <a href={template.demoUrl} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex h-11 items-center gap-2 rounded-xl border border-surface-border px-5 text-sm transition-colors hover:bg-foreground/[0.05]">
                  <ExternalLink className="h-4 w-4" aria-hidden="true" /> Ver demonstração
                </a>
              )}
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
