import type { MetadataRoute } from "next";
import { listPublicTemplates, SITE_URL } from "@/lib/public-catalog";

export const revalidate = 600;

const STATIC_PAGES = ["", "/modelos", "/planos", "/quem-somos", "/marketplace", "/sou-desenvolvedor", "/faq", "/tutorial", "/termos", "/privacidade", "/acordo-desenvolvedor"];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const templates = await listPublicTemplates();
  return [
    ...STATIC_PAGES.map((path) => ({ url: `${SITE_URL}${path}`, changeFrequency: "weekly" as const, priority: path === "" ? 1 : 0.6 })),
    ...templates.map((template) => ({
      url: `${SITE_URL}/modelos/${template.id}`,
      ...(template.updatedAt ? { lastModified: new Date(template.updatedAt) } : {}),
      changeFrequency: "weekly" as const,
      priority: 0.8,
    })),
  ];
}
