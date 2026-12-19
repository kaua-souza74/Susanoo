import { NextResponse } from "next/server";
import { getAdminServiceClient } from "@/lib/admin/server";
import { isSameOriginRequest } from "@/lib/request-origin";
import { DELETION_CONFIRMATION_PHRASE, DELETION_GRACE_DAYS, getUserFromBearer } from "@/lib/account/deletion";

export const runtime = "nodejs";
const NO_STORE = { "Cache-Control": "no-store, max-age=0" };

/** Pede a exclusão: a conta fica desativada por 30 dias e depois os dados pessoais são apagados. */
export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) return NextResponse.json({ error: "Origem inválida" }, { status: 403, headers: NO_STORE });
  const user = await getUserFromBearer(request);
  if (!user) return NextResponse.json({ error: "Sessão inválida" }, { status: 401, headers: NO_STORE });

  let body: { confirmation?: unknown };
  try { body = await request.json(); } catch { body = {}; }
  const confirmation = typeof body.confirmation === "string" ? body.confirmation.trim().toLowerCase() : "";
  if (confirmation !== DELETION_CONFIRMATION_PHRASE) {
    return NextResponse.json({ error: `Digite "${DELETION_CONFIRMATION_PHRASE}" para confirmar.` }, { status: 400, headers: NO_STORE });
  }

  const now = new Date();
  const scheduledFor = new Date(now.getTime() + DELETION_GRACE_DAYS * 86_400_000);
  const db = getAdminServiceClient();
  const { error } = await db.from("profiles")
    .update({ deletion_requested_at: now.toISOString(), deletion_scheduled_for: scheduledFor.toISOString() })
    .eq("id", user.id)
    .is("deleted_at", null);
  if (error) return NextResponse.json({ error: "Não foi possível agendar a exclusão." }, { status: 500, headers: NO_STORE });

  // Encerra as sessões em todos os aparelhos.
  await db.auth.admin.signOut(/^Bearer[ \t]+(\S+)$/i.exec(request.headers.get("authorization") ?? "")?.[1] ?? "", "global").catch(() => undefined);

  return NextResponse.json({ scheduledFor: scheduledFor.toISOString() }, { headers: NO_STORE });
}

/** Desiste da exclusão durante os 30 dias e reativa a conta. */
export async function DELETE(request: Request) {
  if (!isSameOriginRequest(request)) return NextResponse.json({ error: "Origem inválida" }, { status: 403, headers: NO_STORE });
  const user = await getUserFromBearer(request);
  if (!user) return NextResponse.json({ error: "Sessão inválida" }, { status: 401, headers: NO_STORE });

  const db = getAdminServiceClient();
  const { error } = await db.from("profiles")
    .update({ deletion_requested_at: null, deletion_scheduled_for: null })
    .eq("id", user.id)
    .is("deleted_at", null);
  if (error) return NextResponse.json({ error: "Não foi possível reativar a conta." }, { status: 500, headers: NO_STORE });
  // Recria o perfil público (o gatilho só sincroniza quando alguma coluna muda).
  const { data: profile } = await db.from("profiles").select("name").eq("id", user.id).maybeSingle();
  if (profile) await db.from("profiles").update({ name: profile.name }).eq("id", user.id);

  return NextResponse.json({ restored: true }, { headers: NO_STORE });
}
