import "server-only";
import { createClient } from "@supabase/supabase-js";
import { isUserAdmin } from "./access";
import { hasSecondFactor } from "./mfa";

export const ADMIN_SESSION_COOKIE = "susanoo-admin-session";
export async function getAuthenticatedAdminUserId(token: string | undefined): Promise<string | null> {
  if (!token || token.length > 8192) return null;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return null;
  try {
    const client = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
    const { data, error } = await client.auth.getUser(token);
    if (error || !data.user || !isUserAdmin(data.user) || !hasSecondFactor(token)) return null;
    return data.user.id;
  } catch { return null; }
}

export async function isAuthenticatedAdmin(token: string | undefined): Promise<boolean> {
  return (await getAuthenticatedAdminUserId(token)) !== null;
}
