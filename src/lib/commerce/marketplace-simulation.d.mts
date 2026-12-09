import type { SupabaseClient } from "@supabase/supabase-js";
export interface SimulationItem {
  id: string;
  source: "project" | "marketplace_template";
  name: string;
  coverUrl: string | null;
  amountInCents: number | null;
}
export function isMarketplaceSimulationEnabled(nodeEnv: string | undefined, businessWrites: string | undefined): boolean;
export function getPublicSiteUrl(project: { deploy_url?: unknown; demo_url?: unknown; domain_url?: unknown } | null): string | null;
export function loadMarketplaceSimulation(client: SupabaseClient, items: { id: string; source: "project" | "marketplace_template" }[]): Promise<SimulationItem[]>;
