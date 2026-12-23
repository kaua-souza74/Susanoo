import "server-only";

import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { getAdminServiceClient } from "@/lib/admin/server";
import { isSameOriginRequest } from "@/lib/request-origin";

export const runtime = "nodejs";

type AccountRole = "client" | "developer";

function isAccountRole(value: unknown): value is AccountRole {
  return value === "client" || value === "developer";
}

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: "Origem inválida" }, { status: 403 });
  }

  const token = /^Bearer[ \t]+([^\s,]+)$/i.exec(request.headers.get("authorization") ?? "")?.[1];
  if (!token) {
    return NextResponse.json({ error: "Sessão ausente" }, { status: 401 });
  }

  let body: { role?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Dados inválidos" }, { status: 400 });
  }
  if (!isAccountRole(body.role)) {
    return NextResponse.json({ error: "Tipo de conta inválido" }, { status: 400 });
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!supabaseUrl || !publishableKey) {
    return NextResponse.json({ error: "Autenticação indisponível" }, { status: 500 });
  }

  const verifier = createClient(supabaseUrl, publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { data: { user }, error: authError } = await verifier.auth.getUser(token);
  if (authError || !user) {
    return NextResponse.json({ error: "Sessão inválida" }, { status: 401 });
  }

  const providers = new Set<string>([
    typeof user.app_metadata?.provider === "string" ? user.app_metadata.provider : "",
    ...(user.identities ?? []).map((identity) => identity.provider),
  ]);
  if (!providers.has("google") && !providers.has("github")) {
    return NextResponse.json({ error: "Esta rota aceita apenas contas Google ou GitHub" }, { status: 403 });
  }

  const admin = getAdminServiceClient();
  const { data: profile, error: profileError } = await admin
    .from("profiles")
    .select("role, onboarding_completed")
    .eq("id", user.id)
    .maybeSingle();

  if (profileError) {
    return NextResponse.json({ error: "Não foi possível consultar o perfil" }, { status: 500 });
  }
  if (profile?.role === "admin") {
    return NextResponse.json({ role: "admin", assigned: false });
  }
  if (!profile || !isAccountRole(profile.role)) {
    return NextResponse.json({ error: "Perfil ainda não está disponível" }, { status: 409 });
  }

  let currentRole: AccountRole = profile.role;
  let assigned = false;
  const accountAgeMs = Date.now() - Date.parse(user.created_at);
  const isNewOAuthAccount = Number.isFinite(accountAgeMs) && accountAgeMs >= 0 && accountAgeMs <= 15 * 60 * 1000;

  if (body.role === "developer" && currentRole === "client" && profile.onboarding_completed !== true && isNewOAuthAccount) {
    const { data: updated, error: updateError } = await admin
      .from("profiles")
      .update({ role: "developer" })
      .eq("id", user.id)
      .eq("role", "client")
      .eq("onboarding_completed", false)
      .select("role")
      .maybeSingle();

    if (updateError) {
      return NextResponse.json({ error: "Não foi possível salvar o tipo de perfil" }, { status: 500 });
    }
    if (updated?.role === "developer") {
      currentRole = "developer";
      assigned = true;
    } else {
      const { data: latestProfile, error: latestError } = await admin
        .from("profiles")
        .select("role")
        .eq("id", user.id)
        .maybeSingle();
      if (latestError || !latestProfile || !isAccountRole(latestProfile.role)) {
        return NextResponse.json({ error: "Não foi possível confirmar o tipo de perfil" }, { status: 500 });
      }
      currentRole = latestProfile.role;
    }
  }

  return NextResponse.json({ role: currentRole, assigned });
}
