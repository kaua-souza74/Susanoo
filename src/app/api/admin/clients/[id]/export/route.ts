import { NextRequest, NextResponse } from "next/server";
import { authorizeAdminRequest, getAdminServiceClient, isValidUUID } from "@/lib/admin/server";
import { adminMayReadChat, adminMayReadProject, openSupportCalls } from "@/lib/chat/support-access";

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
  const adminId = auth.userId!;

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

  // A cópia passa pelas mãos da equipe: conversa particular só entra se a Susanoo foi chamada nela.
  const key = "messages (user_id)";
  const messages = (data[key] ?? []) as { chat_id: string | null; project_id: string | null }[];
  let privateMessages = 0;
  if (messages.length) {
    try {
      const [calls, chats, projects] = await Promise.all([
        openSupportCalls(db),
        db.from("chats").select("id,type,user_id,participants").in("id", [...new Set(messages.flatMap((m) => m.chat_id ?? []))]),
        db.from("projects").select("id,client_id,developer_id").in("id", [...new Set(messages.flatMap((m) => m.project_id ?? []))]),
      ]);
      if (chats.error || projects.error) throw new Error("conversation lookup failed");
      const allowed = new Set([
        ...chats.data.filter((chat) => adminMayReadChat(chat, adminId, calls)).map((chat) => chat.id),
        ...projects.data.filter((project) => adminMayReadProject(project, adminId, calls)).map((project) => project.id),
      ]);
      data[key] = messages.filter((m) => allowed.has((m.chat_id ?? m.project_id) as string));
      privateMessages = messages.length - data[key].length;
    } catch {
      return NextResponse.json({ error: "Não foi possível separar as conversas particulares." }, { status: 503 });
    }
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
    ...(privateMessages ? { conversas_particulares: `${privateMessages} mensagem(ns) em conversas que a equipe não lê. A pessoa vê todas no próprio chat.` } : {}),
  };

  return new NextResponse(JSON.stringify(body, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="dados-susanoo-${id}.json"`,
      "Cache-Control": "no-store",
    },
  });
}
