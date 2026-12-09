import type { SupabaseClient } from "@supabase/supabase-js";
export function persistOwnProfile(client: SupabaseClient, userId: string | undefined, metadata: Record<string, unknown>, profile: Record<string, unknown>): Promise<void>;
