import "server-only";

import { NextResponse } from "next/server";
import { getAdminServiceClient } from "@/lib/admin/server";
import { getUserFromBearer } from "@/lib/account/deletion";
import { isSameOriginRequest } from "@/lib/request-origin";
import { getDeveloperBalance, PAYOUT_HOLD_DAYS } from "@/lib/payouts/balance";
import {
  isValidCnpj,
  isValidCpf,
  maskSensitive,
  normalizePixKey,
  onlyDigits,
  type DocumentType,
  type PixKeyType,
} from "@/lib/payouts/validation";

export const runtime = "nodejs";

const NO_STORE = { "Cache-Control": "private, no-store" };
const PIX_TYPES = new Set<PixKeyType>(["cpf", "cnpj", "email", "phone", "random"]);

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE });
}

async function requireDeveloper(request: Request) {
  const user = await getUserFromBearer(request);
  if (!user || user.is_anonymous) return { error: json({ error: "Sessão inválida ou expirada." }, 401) };
  const { data: profile, error } = await getAdminServiceClient()
    .from("profiles").select("role, deleted_at").eq("id", user.id).maybeSingle();
  if (error) return { error: json({ error: "Não foi possível validar sua conta." }, 503) };
  if (!profile || profile.role !== "developer" || profile.deleted_at) {
    return { error: json({ error: "Recebimentos são só para contas de desenvolvedor." }, 403) };
  }
  return { userId: user.id };
}

type AccountRow = {
  holder_name: string;
  document_type: DocumentType;
  document: string;
  pix_key_type: PixKeyType;
  pix_key: string;
  status: "pending" | "verified" | "rejected";
  review_note: string | null;
  updated_at: string;
};

// O documento e a chave saem mascarados: a tela só precisa confirmar qual conta está cadastrada.
function publicAccount(row: AccountRow | null) {
  if (!row) return null;
  return {
    holderName: row.holder_name,
    documentType: row.document_type,
    documentMasked: maskSensitive(row.document),
    pixKeyType: row.pix_key_type,
    pixKeyMasked: maskSensitive(row.pix_key),
    status: row.status,
    reviewNote: row.review_note,
    updatedAt: row.updated_at,
  };
}

/** Dados de recebimento, saldo e últimos repasses do desenvolvedor logado. */
export async function GET(request: Request) {
  const auth = await requireDeveloper(request);
  if (auth.error) return auth.error;

  try {
    const db = getAdminServiceClient();
    const [account, payouts, balance] = await Promise.all([
      db.from("developer_payout_accounts")
        .select("holder_name, document_type, document, pix_key_type, pix_key, status, review_note, updated_at")
        .eq("user_id", auth.userId).maybeSingle<AccountRow>(),
      db.from("developer_payouts")
        .select("id, amount_cents, status, reference, paid_at")
        .eq("dev_id", auth.userId).order("paid_at", { ascending: false }).limit(20),
      getDeveloperBalance(auth.userId),
    ]);
    if (account.error || payouts.error) return json({ error: "Não foi possível carregar seus recebimentos." }, 503);
    return json({
      account: publicAccount(account.data ?? null),
      balance,
      holdDays: PAYOUT_HOLD_DAYS,
      payouts: (payouts.data ?? []).map((row) => ({
        id: row.id, amountCents: row.amount_cents, status: row.status, reference: row.reference, paidAt: row.paid_at,
      })),
    });
  } catch {
    return json({ error: "Não foi possível carregar seus recebimentos." }, 503);
  }
}

/** Cadastra ou troca a conta de recebimento. Toda troca volta para análise da equipe. */
export async function PUT(request: Request) {
  if (!isSameOriginRequest(request)) return json({ error: "Origem inválida." }, 403);
  const auth = await requireDeveloper(request);
  if (auth.error) return auth.error;

  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return json({ error: "Dados inválidos." }, 400); }

  const holderName = typeof body.holderName === "string" ? body.holderName.trim().replace(/\s+/g, " ") : "";
  const documentType = body.documentType === "cnpj" ? "cnpj" : body.documentType === "cpf" ? "cpf" : null;
  const document = typeof body.document === "string" ? onlyDigits(body.document) : "";
  const pixKeyType = typeof body.pixKeyType === "string" && PIX_TYPES.has(body.pixKeyType as PixKeyType)
    ? body.pixKeyType as PixKeyType : null;
  const pixKey = pixKeyType && typeof body.pixKey === "string" ? normalizePixKey(pixKeyType, body.pixKey) : null;

  if (holderName.length < 3 || holderName.length > 120) return json({ error: "Informe o nome completo do titular." }, 400);
  if (!documentType) return json({ error: "Escolha CPF ou CNPJ." }, 400);
  if (documentType === "cpf" ? !isValidCpf(document) : !isValidCnpj(document)) {
    return json({ error: documentType === "cpf" ? "CPF inválido." : "CNPJ inválido." }, 400);
  }
  if (!pixKeyType || !pixKey) return json({ error: "Chave Pix inválida para o tipo escolhido." }, 400);
  // A chave CPF/CNPJ precisa ser do próprio titular: evita repasse para conta de terceiros.
  if ((pixKeyType === "cpf" || pixKeyType === "cnpj") && pixKey !== document) {
    return json({ error: "A chave Pix de CPF ou CNPJ precisa ser o mesmo documento do titular." }, 400);
  }
  if (body.acceptedTerms !== true) return json({ error: "Confirme que a conta é sua para continuar." }, 400);

  const now = new Date().toISOString();
  const { data, error } = await getAdminServiceClient()
    .from("developer_payout_accounts")
    .upsert({
      user_id: auth.userId,
      holder_name: holderName,
      document_type: documentType,
      document,
      pix_key_type: pixKeyType,
      pix_key: pixKey,
      status: "pending",
      review_note: null,
      accepted_terms_at: now,
      updated_at: now,
    }, { onConflict: "user_id" })
    .select("holder_name, document_type, document, pix_key_type, pix_key, status, review_note, updated_at")
    .single<AccountRow>();
  if (error) return json({ error: "Não foi possível salvar sua conta de recebimento." }, 503);

  return json({ account: publicAccount(data) });
}
