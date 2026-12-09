import type { SupabaseClient } from "@supabase/supabase-js";
export function simulatedProjectId(userId: string, source: string, sourceId: string): string;
export function fulfillDevelopmentPurchase(client: SupabaseClient, userId: string, items: { id: string; source: "project" | "marketplace_template" }[]): Promise<{ projectIds: string[]; created: number }>;
