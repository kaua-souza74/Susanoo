import "server-only";
import { NextRequest, NextResponse } from "next/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { ADMIN_SESSION_COOKIE, getAuthenticatedAdminUserId } from "./auth";
import { isSameOriginRequest } from "@/lib/request-origin";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidUUID(id: string | null | undefined): boolean {
  if (!id || typeof id !== "string") return false;
  return UUID_REGEX.test(id);
}

export function getAdminServiceClient(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceKey) {
    throw new Error("Missing Supabase configuration for admin operations");
  }

  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

export async function authorizeAdminRequest(request: NextRequest): Promise<{ authorized: boolean; userId?: string; response?: NextResponse }> {
  const mutation = !["GET", "HEAD", "OPTIONS"].includes(request.method);
  const origin = request.headers.get("origin");
  const bearerToken = /^Bearer[ \t]+([^\s,]+)$/i.exec(request.headers.get("authorization") ?? "")?.[1];
  if (mutation && ((origin !== null && !isSameOriginRequest(request)) || (origin === null && !bearerToken))) {
    return { authorized: false, response: NextResponse.json({ error: "Origem da operação administrativa inválida" }, { status: 403 }) };
  }
  const token = mutation && origin === null
    ? bearerToken
    : request.cookies.get(ADMIN_SESSION_COOKIE)?.value || bearerToken;

  if (!token) {
    return {
      authorized: false,
      response: NextResponse.json({ error: "Acesso negado: Sessão administrativa ausente" }, { status: 403 }),
    };
  }

  const userId = await getAuthenticatedAdminUserId(token);
  if (!userId) {
    return {
      authorized: false,
      response: NextResponse.json({ error: "Acesso negado: Credencial não autorizada" }, { status: 403 }),
    };
  }

  return { authorized: true, userId };
}
