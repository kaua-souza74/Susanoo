import "server-only";

import { createClient } from "@supabase/supabase-js";
import { NextRequest, NextResponse } from "next/server";
import { getAdminServiceClient } from "@/lib/admin/server";

export const runtime = "nodejs";

function json(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
}

export async function GET(request: NextRequest) {
  const token = /^Bearer[ \t]+([^\s,]+)$/i.exec(request.headers.get("authorization") ?? "")?.[1];
  if (!token || token.length > 8192) return json({ error: "Sessão ausente ou inválida" }, 401);

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!supabaseUrl || !publishableKey) return json({ error: "Autenticação indisponível" }, 503);

  const authClient = createClient(supabaseUrl, publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { data: authData, error: authError } = await authClient.auth.getUser(token);
  if (authError || !authData.user || authData.user.is_anonymous) {
    return json({ error: "Sessão expirada" }, 401);
  }

  try {
    const { data, error } = await getAdminServiceClient()
      .from("marketplace_templates")
      .select("id,name,price,status,views,sales_count,cover_images,created_at")
      .eq("dev_id", authData.user.id)
      .order("created_at", { ascending: false });

    if (error) return json({ error: "Não foi possível carregar seus sites" }, 503);
    return json({ templates: data ?? [] });
  } catch {
    return json({ error: "Não foi possível carregar seus sites" }, 503);
  }
}
