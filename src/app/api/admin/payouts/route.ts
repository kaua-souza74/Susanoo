import { NextRequest, NextResponse } from "next/server";
import { authorizeAdminRequest, getAdminServiceClient, isValidUUID } from "@/lib/admin/server";
import { getDeveloperBalance } from "@/lib/payouts/balance";

const NO_STORE = { "Cache-Control": "private, no-store" };
const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: NO_STORE });

/**
 * Repasses aos desenvolvedores: contas de recebimento, saldo de cada um e histórico.
 * A chave Pix vai completa porque a equipe precisa dela para enviar o Pix.
 */
export async function GET(request: NextRequest) {
  const auth = await authorizeAdminRequest(request);
  if (!auth.authorized || auth.response) return auth.response;

  try {
    const db = getAdminServiceClient();
    const [accounts, sellers, payouts] = await Promise.all([
      db.from("developer_payout_accounts").select("user_id,holder_name,document_type,document,pix_key_type,pix_key,status,review_note,updated_at"),
      db.from("marketplace_purchases").select("dev_id").not("dev_id", "is", null).limit(5000),
      db.from("developer_payouts").select("id,dev_id,amount_cents,status,reference,note,paid_at").order("paid_at", { ascending: false }).limit(100),
    ]);
    if (accounts.error || sellers.error || payouts.error) return json({ error: "Não foi possível carregar os repasses." }, 500);

    const devIds = new Set<string>();
    for (const row of accounts.data ?? []) devIds.add(row.user_id);
    for (const row of sellers.data ?? []) if (row.dev_id) devIds.add(row.dev_id);

    const ids = [...devIds];
    const { data: profiles, error: profilesError } = ids.length
      ? await db.from("profiles").select("id,name,email,deleted_at").in("id", ids)
      : { data: [], error: null };
    if (profilesError) return json({ error: "Não foi possível carregar os desenvolvedores." }, 500);
    const people = new Map((profiles ?? []).map((p) => [p.id, p]));
    const accountByDev = new Map((accounts.data ?? []).map((a) => [a.user_id, a]));

    const developers = await Promise.all(ids.map(async (id) => {
      const person = people.get(id);
      return {
        id,
        name: person?.deleted_at ? "Conta excluída" : person?.name ?? null,
        email: person?.deleted_at ? null : person?.email ?? null,
        account: accountByDev.get(id) ?? null,
        balance: await getDeveloperBalance(id),
      };
    }));
    developers.sort((a, b) => b.balance.availableCents - a.balance.availableCents);

    return json({
      developers,
      payouts: (payouts.data ?? []).map((p) => ({ ...p, developerName: people.get(p.dev_id)?.name ?? null })),
    });
  } catch {
    return json({ error: "Não foi possível carregar os repasses." }, 500);
  }
}

/**
 * Ações da equipe:
 * - review: aprova ou recusa a conta de recebimento;
 * - pay: registra um Pix já enviado (não envia dinheiro, só anota);
 * - reverse: marca um repasse registrado como desfeito.
 */
export async function POST(request: NextRequest) {
  const auth = await authorizeAdminRequest(request);
  if (!auth.authorized || auth.response) return auth.response;

  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return json({ error: "Dados inválidos." }, 400); }
  const db = getAdminServiceClient();

  if (body.action === "review") {
    const devId = String(body.devId ?? "");
    const status = body.status === "verified" ? "verified" : body.status === "rejected" ? "rejected" : null;
    const note = typeof body.note === "string" ? body.note.trim().slice(0, 300) : "";
    if (!isValidUUID(devId) || !status) return json({ error: "Dados inválidos." }, 400);
    if (status === "rejected" && !note) return json({ error: "Explique o motivo da recusa para o desenvolvedor." }, 400);
    const { data, error } = await db.from("developer_payout_accounts")
      .update({ status, review_note: status === "rejected" ? note : null, updated_at: new Date().toISOString() })
      .eq("user_id", devId).select("user_id").maybeSingle();
    if (error) return json({ error: "Não foi possível salvar a análise." }, 500);
    if (!data) return json({ error: "Conta de recebimento não encontrada." }, 404);
    return json({ ok: true });
  }

  if (body.action === "pay") {
    const devId = String(body.devId ?? "");
    const amountCents = Number(body.amountCents);
    const reference = typeof body.reference === "string" ? body.reference.trim().slice(0, 120) : "";
    if (!isValidUUID(devId) || !Number.isInteger(amountCents) || amountCents <= 0) return json({ error: "Valor inválido." }, 400);
    if (!reference) return json({ error: "Informe o ID da transação Pix (E2E) ou outra referência do comprovante." }, 400);

    const { data: account, error: accountError } = await db.from("developer_payout_accounts").select("status").eq("user_id", devId).maybeSingle();
    if (accountError) return json({ error: "Não foi possível conferir a conta." }, 500);
    if (account?.status !== "verified") return json({ error: "Aprove a conta de recebimento antes de registrar um repasse." }, 409);

    const balance = await getDeveloperBalance(devId);
    if (amountCents > balance.availableCents) return json({ error: "O valor passa do saldo disponível deste desenvolvedor." }, 409);

    const { error } = await db.from("developer_payouts").insert({ dev_id: devId, amount_cents: amountCents, reference, created_by: auth.userId ?? null });
    if (error) return json({ error: "Não foi possível registrar o repasse." }, 500);
    return json({ ok: true });
  }

  if (body.action === "reverse") {
    const payoutId = String(body.payoutId ?? "");
    if (!isValidUUID(payoutId)) return json({ error: "Repasse inválido." }, 400);
    const { data, error } = await db.from("developer_payouts").update({ status: "reversed" }).eq("id", payoutId).eq("status", "paid").select("id").maybeSingle();
    if (error) return json({ error: "Não foi possível desfazer o repasse." }, 500);
    if (!data) return json({ error: "Repasse não encontrado ou já desfeito." }, 404);
    return json({ ok: true });
  }

  return json({ error: "Ação desconhecida." }, 400);
}
