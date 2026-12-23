import { NextRequest, NextResponse } from "next/server";
import { authorizeAdminRequest, getAdminServiceClient, isValidUUID } from "@/lib/admin/server";

/** Progresso do selo Verificado (critérios em docs/plano-oferta.md). */
export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await authorizeAdminRequest(request);
  if (!auth.authorized || auth.response) return auth.response;
  const { id } = await context.params;
  if (!isValidUUID(id)) return NextResponse.json({ error: "Conta inválida" }, { status: 400 });

  const db = getAdminServiceClient();
  const { data: profile } = await db.from("profiles").select("verified,team_member,rating,reviews,created_at,avatar_url,bio").eq("id", id).maybeSingle();
  if (!profile) return NextResponse.json({ error: "Perfil não encontrado" }, { status: 404 });
  const since = new Date(Date.now() - 90 * 86_400_000).toISOString();
  const [{ count: sales }, { count: refunds }] = await Promise.all([
    db.from("marketplace_purchases").select("id", { count: "exact", head: true }).eq("dev_id", id).eq("status", "completed"),
    db.from("marketplace_purchases").select("id", { count: "exact", head: true }).eq("dev_id", id).eq("status", "refunded").gte("created_at", since),
  ]);
  const accountDays = Math.floor((Date.now() - new Date(profile.created_at).getTime()) / 86_400_000);
  const criteria = {
    sales: sales ?? 0,
    rating: Number(profile.rating) || 0,
    reviews: Number(profile.reviews) || 0,
    refunds_90d: refunds ?? 0,
    account_days: accountDays,
    profile_complete: Boolean(profile.avatar_url) && (profile.bio ?? "").length >= 20,
  };
  const eligible = criteria.sales >= 5 && criteria.rating >= 4.5 && criteria.reviews >= 3 && criteria.refunds_90d === 0 && criteria.account_days >= 30 && criteria.profile_complete;
  return NextResponse.json({ verified: Boolean(profile.verified), team_member: Boolean(profile.team_member), criteria, eligible });
}

/** Dá ou tira os selos. Verificado muda a taxa para 8%; Equipe Susanoo é só para os administradores. */
export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await authorizeAdminRequest(request);
  if (!auth.authorized || auth.response) return auth.response;
  const { id } = await context.params;
  if (!isValidUUID(id)) return NextResponse.json({ error: "Conta inválida" }, { status: 400 });

  const body = (await request.json().catch(() => null)) as { verified?: unknown; team_member?: unknown } | null;
  const patch: { verified?: boolean; team_member?: boolean } = {};
  if (typeof body?.verified === "boolean") patch.verified = body.verified;
  if (typeof body?.team_member === "boolean") patch.team_member = body.team_member;
  if (!Object.keys(patch).length) return NextResponse.json({ error: "Nada para mudar" }, { status: 400 });

  const db = getAdminServiceClient();
  if (patch.team_member) {
    const { data } = await db.auth.admin.getUserById(id);
    if (data?.user?.app_metadata?.is_admin !== true) {
      return NextResponse.json({ error: "O selo Equipe Susanoo é só para administradores." }, { status: 400 });
    }
  }
  const { error } = await db.from("profiles").update(patch).eq("id", id);
  if (error) return NextResponse.json({ error: "Não foi possível salvar o selo." }, { status: 503 });
  return NextResponse.json({ ok: true, ...patch });
}
