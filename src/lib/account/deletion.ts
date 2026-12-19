import "server-only";

import { createClient, type User } from "@supabase/supabase-js";
import { getAdminServiceClient } from "@/lib/admin/server";

export const DELETION_CONFIRMATION_PHRASE = "excluir minha conta";
export const DELETION_GRACE_DAYS = 30;

/** Valida o token Bearer do pedido e devolve o usuário dono dele. */
export async function getUserFromBearer(request: Request): Promise<User | null> {
  const token = /^Bearer[ \t]+([^\s,]+)$/i.exec(request.headers.get("authorization") ?? "")?.[1];
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!token || !url || !key) return null;
  const verifier = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { data: { user }, error } = await verifier.auth.getUser(token);
  return error || !user ? null : user;
}

/**
 * Apaga os dados pessoais de uma conta cuja carência terminou.
 * Compras e pagamentos ficam (registro financeiro), sem nome nem e-mail.
 * Mensagens enviadas em conversas com outras pessoas também ficam.
 */
export async function purgeAccount(userId: string) {
  const db = getAdminServiceClient();

  const steps: Array<PromiseLike<{ error: unknown }>> = [
    db.from("likes").delete().eq("user_id", userId),
    db.from("cart_items").delete().eq("user_id", userId),
    db.from("notifications").delete().eq("user_id", userId),
    // Templates de desenvolvedor saem do marketplace.
    db.from("marketplace_templates").update({ status: "removed" }).eq("dev_id", userId),
  ];
  for (const step of steps) {
    const { error } = await step;
    if (error) throw new Error("purge_step_failed");
  }

  // Bloqueia o login antes de marcar deleted_at: se este passo falhar, o cron tenta de novo amanhã.
  // O login deixa de existir: e-mail trocado por um endereço inválido, sem metadados e bloqueado.
  const { error: authError } = await db.auth.admin.updateUserById(userId, {
    email: `excluida-${userId}@contas-excluidas.invalid`,
    user_metadata: {},
    ban_duration: "876000h",
  });
  if (authError) throw new Error("purge_auth_failed");

  const { error: profileError } = await db.from("profiles").update({
    name: "Conta excluída",
    email: null,
    bio: null,
    location: null,
    avatar_url: null,
    banner_url: null,
    skills: [],
    education: null,
    phone: null,
    website: null,
    github: null,
    linkedin: null,
    store_name: null,
    segment: null,
    cnpj: null,
    city: null,
    state: null,
    social_links: {},
    deleted_at: new Date().toISOString(),
  }).eq("id", userId);
  if (profileError) throw new Error("purge_profile_failed");
}
