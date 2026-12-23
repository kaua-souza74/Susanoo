import { NextRequest, NextResponse } from "next/server";
import { isUserAdmin } from "@/lib/admin/access";
import { authorizeAdminRequest, getAdminServiceClient, isValidUUID } from "@/lib/admin/server";
import { purgeAccount } from "@/lib/account/deletion";

const DELETE_CONFIRMATION = "excluir";
const BAN_FOREVER = "876000h";

/**
 * Desativa, reativa ou exclui a conta de um cliente.
 * Desativar bloqueia o login e guarda tudo; excluir apaga os dados pessoais e mantém compras e pagamentos.
 */
export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await authorizeAdminRequest(request);
  if (!auth.authorized || auth.response) return auth.response;

  const { id } = await context.params;
  if (!isValidUUID(id)) return NextResponse.json({ error: "Conta inválida" }, { status: 400 });
  if (id === auth.userId) return NextResponse.json({ error: "Você não pode mudar a sua própria conta por aqui" }, { status: 400 });

  const body = (await request.json().catch(() => null)) as { action?: unknown; confirm?: unknown } | null;
  const action = body?.action;
  if (action !== "deactivate" && action !== "reactivate" && action !== "delete") {
    return NextResponse.json({ error: "Ação inválida" }, { status: 400 });
  }

  const db = getAdminServiceClient();
  const [{ data: authUser, error: userError }, { data: profile }] = await Promise.all([
    db.auth.admin.getUserById(id),
    db.from("profiles").select("role, deleted_at").eq("id", id).maybeSingle(),
  ]);
  if (userError || !authUser?.user) return NextResponse.json({ error: "Conta não encontrada" }, { status: 404 });
  if (isUserAdmin(authUser.user) || profile?.role === "admin") {
    return NextResponse.json({ error: "Contas de administrador não podem ser desativadas nem excluídas por aqui" }, { status: 403 });
  }
  if (profile?.deleted_at) return NextResponse.json({ error: "Esta conta já foi excluída" }, { status: 409 });

  if (action === "delete") {
    if (body?.confirm !== DELETE_CONFIRMATION) {
      return NextResponse.json({ error: `Digite "${DELETE_CONFIRMATION}" para confirmar` }, { status: 400 });
    }
    try {
      await purgeAccount(id);
    } catch {
      return NextResponse.json({ error: "Não foi possível excluir a conta. Nada do que já foi apagado se perde; tente de novo." }, { status: 500 });
    }
    return NextResponse.json({ status: "deleted" });
  }

  const { error } = await db.auth.admin.updateUserById(id, { ban_duration: action === "deactivate" ? BAN_FOREVER : "none" });
  if (error) return NextResponse.json({ error: "Não foi possível atualizar a conta" }, { status: 500 });
  return NextResponse.json({ status: action === "deactivate" ? "deactivated" : "active" });
}
