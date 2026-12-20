import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/public-catalog";

/** Só as páginas públicas são indexadas; painel, API e áreas logadas ficam de fora. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/admin", "/api/", "/dashboard", "/checkout", "/chat", "/projects", "/orders", "/timeline", "/kanban", "/requests", "/developers", "/welcome", "/login", "/reset-password"],
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
