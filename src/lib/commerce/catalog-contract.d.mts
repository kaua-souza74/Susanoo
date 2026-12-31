import type { PostgrestError, SupabaseClient } from "@supabase/supabase-js";
export interface CatalogTemplate {
  id: string; dev_id: string; name: string; description: string | null; category: string | null;
  demo_url: string | null; delivery_type: string | null; price: number | string | null;
  tags: string[] | null; cover_images: string[] | null; status: string; created_at: string;
  updated_at: string | null; specifications?: { label: string; val: string }[]; installments?: number | null;
}
export const PUBLIC_TEMPLATE_FIELDS: string;
export const MIN_SITE_PRICE: number;
export function parseCatalogPrice(value: unknown): number | null;
export function parseSpecifications(value: string): { label: string; val: string }[];
export function loadApprovedTemplates(client: SupabaseClient): Promise<{ data: CatalogTemplate[] | null; error: PostgrestError | null }>;
