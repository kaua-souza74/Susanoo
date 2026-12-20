import "server-only";

export const SITE_URL = "https://susanoo.com.br";
const REVALIDATE_SECONDS = 600;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type PublicTemplate = {
  id: string;
  name: string;
  description: string | null;
  price: number | null;
  demoUrl: string | null;
  tags: string[];
  covers: string[];
  updatedAt: string | null;
};

/** Leitura pública e em cache: só o que já é visível no Marketplace, com a chave pública. */
async function readTemplates(query: string): Promise<Record<string, unknown>[]> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return [];
  try {
    const response = await fetch(`${url}/rest/v1/marketplace_templates?${query}`, {
      headers: { apikey: key, Authorization: `Bearer ${key}` },
      next: { revalidate: REVALIDATE_SECONDS, tags: ["public-catalog"] },
      signal: AbortSignal.timeout(8_000),
    });
    if (!response.ok) return [];
    const rows = await response.json();
    return Array.isArray(rows) ? rows : [];
  } catch { return []; }
}

const httpsOnly = (value: unknown) => {
  if (typeof value !== "string") return null;
  try { const url = new URL(value); return url.protocol === "https:" && !url.username && !url.password ? url.href : null; } catch { return null; }
};

function toTemplate(row: Record<string, unknown>): PublicTemplate {
  const price = Number(row.price);
  return {
    id: String(row.id),
    name: String(row.name ?? "Modelo"),
    description: typeof row.description === "string" ? row.description : null,
    price: row.price === null || row.price === "" || !Number.isFinite(price) || price <= 0 ? null : price,
    demoUrl: httpsOnly(row.demo_url),
    tags: Array.isArray(row.tags) ? row.tags.filter((tag): tag is string => typeof tag === "string").slice(0, 12) : [],
    covers: Array.isArray(row.cover_images) ? row.cover_images.map(httpsOnly).filter((cover): cover is string => Boolean(cover)).slice(0, 8) : [],
    updatedAt: typeof row.updated_at === "string" ? row.updated_at : typeof row.created_at === "string" ? row.created_at : null,
  };
}

const FIELDS = "id,name,description,price,demo_url,tags,cover_images,created_at,updated_at";

export async function getPublicTemplate(id: string): Promise<PublicTemplate | null> {
  if (!UUID.test(id)) return null;
  const [row] = await readTemplates(`select=${FIELDS}&status=eq.approved&id=eq.${id}&limit=1`);
  return row ? toTemplate(row) : null;
}

export async function listPublicTemplates(): Promise<PublicTemplate[]> {
  return (await readTemplates(`select=${FIELDS}&status=eq.approved&order=created_at.desc&limit=1000`)).map(toTemplate);
}
