import { NextRequest, NextResponse } from "next/server";
import { authorizeAdminRequest, getAdminServiceClient, isValidUUID } from "@/lib/admin/server";

/** Tabelas com dados da pessoa e a coluna que aponta para ela. */
const SOURCES: Array<[table: string, column: string]> = [
  ["projects", "client_id"],
  ["projects", "developer_id"],
  ["custom_site_requests", "client_id"],
  ["payment_orders", "user_id"],
  ["marketplace_purchases", "buyer_id"],
  ["marketplace_purchases", "dev_id"],
  ["marketplace_templates", "dev_id"],
  ["reviews", "user_id"],
  ["likes", "user_id"],
  ["cart_items", "user_id"],
  ["client_interests", "user_id"],
  ["messages", "user_id"],
  ["notifications", "user_id"],
  ["customization_markers", "author_id"],
  ["marketplace_seller_requests", "user_id"],
  ["marketplace_developer_agreement_acceptances", "user_id"],
  ["developer_payout_requests", "dev_id"],
  ["developer_payouts", "dev_id"],
];

/**
 * Cópia dos dados pessoais de uma conta (pedido LGPD), em JSON para a equipe enviar pelo chat.
 * Não inclui segredos de pagamento: só o que já está nas tabelas do app.
 */
export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await authorizeAdminRequest(request);
  if (!auth.authorized || auth.response) return auth.response;

  const { id } = await context.params;
  if (!isValidUUID(id)) return NextResponse.json({ error: "Conta inválida" }, { status: 400 });

  const db = getAdminServiceClient();
  const [{ data: authData, error: authError }, { data: profile }] = await Promise.all([
    db.auth.admin.getUserById(id),
    db.from("profiles").select("*").eq("id", id).maybeSingle(),
  ]);
  if (authError || !authData?.user) return NextResponse.json({ error: "Conta não encontrada" }, { status: 404 });
  const user = authData.user;

  const data: Record<string, unknown[]> = {};
  for (const [table, column] of SOURCES) {
    const { data: rows, error } = await db.from(table).select("*").eq(column, id).limit(5000);
    if (error) continue;
    if (rows?.length) data[`${table} (${column})`] = rows;
  }

  const body = {
    gerado_em: new Date().toISOString(),
    conta: {
      id: user.id,
      email: user.email ?? null,
      criada_em: user.created_at,
      ultimo_login: user.last_sign_in_at ?? null,
      formas_de_login: user.app_metadata?.providers ?? [],
    },
    perfil: profile ?? null,
    dados: data,
  };

  return new NextResponse(JSON.stringify(body, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="dados-susanoo-${id}.json"`,
      "Cache-Control": "no-store",
    },
  });
}
