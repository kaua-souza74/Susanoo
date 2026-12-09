import "server-only";
import { createClient } from "@supabase/supabase-js";
import { isSameOriginRequest } from "@/lib/request-origin";

export class DevelopmentRequestError extends Error {
  status: number;
  constructor(message: string, status: number) { super(message); this.status = status; }
}

export function assertFunctionalDevelopment(request: Request, mutation = false) {
  if (process.env.NODE_ENV !== "development" || process.env.SUSANOO_DEV_BUSINESS_WRITES !== "true") {
    throw new DevelopmentRequestError("Recurso disponível somente no desenvolvimento local.", 404);
  }
  const target = new URL(request.url);
  const hosts = new Set(["127.0.0.1:3000", "localhost:3000", "[::1]:3000"]);
  if (target.protocol !== "http:" || !hosts.has(target.host) || (request.headers.get("host") && !hosts.has(request.headers.get("host")!))) {
    throw new DevelopmentRequestError("Destino local inválido.", 403);
  }
  if (mutation && (!isSameOriginRequest(request) || request.headers.get("sec-fetch-site") === "cross-site")) {
    throw new DevelopmentRequestError("Origem da ação inválida.", 403);
  }
  if (process.env.NEXT_PUBLIC_SUPABASE_URL !== "https://dgbubqnzzttdkmlnifsa.supabase.co") {
    throw new DevelopmentRequestError("Configuração do Supabase não corresponde ao destino de teste autorizado.", 503);
  }
}

export async function functionalUserClient(request: Request) {
  const token = request.headers.get("authorization")?.match(/^Bearer\s+([^\s]+)$/i)?.[1];
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!token || !url || !key) throw new DevelopmentRequestError("Entre na sua conta para continuar.", 401);
  const client = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const { data, error } = await client.auth.getUser(token);
  if (error || !data.user || data.user.is_anonymous) throw new DevelopmentRequestError("Sessão inválida ou expirada.", 401);
  return { client, user: data.user };
}

export function developmentFailure(error: unknown) {
  if (error instanceof DevelopmentRequestError) return Response.json({ error: error.message }, { status: error.status, headers: { "Cache-Control": "private, no-store" } });
  return Response.json({ error: error instanceof Error ? error.message : "Não foi possível concluir a operação local." }, { status: 500, headers: { "Cache-Control": "private, no-store" } });
}
