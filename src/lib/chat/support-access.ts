import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

export type ConversationRef = { chat_id?: string | null; project_id?: string | null };

/**
 * Conversas particulares que um admin pode ler agora: as em que alguém chamou a Susanoo e o chamado continua aberto.
 * É a mesma regra de public.can_read_susanoo_context, repetida aqui porque o service role passa por cima do RLS.
 */
export async function openSupportCalls(service: SupabaseClient): Promise<{ id: string; chat_id: string | null; project_id: string | null; opened_by: string | null; reason: string | null; created_at: string; expires_at: string }[]> {
  const { data, error } = await service.from("support_calls")
    .select("id,chat_id,project_id,opened_by,reason,created_at,expires_at")
    .is("closed_at", null).gt("expires_at", new Date().toISOString());
  if (error) throw new Error(`Could not load support calls: ${error.message}`);
  return data ?? [];
}

type Chat = { id: string; type: string | null; user_id: string | null; participants: string[] | null };
type Project = { id: string; client_id: string | null; developer_id: string | null };

export const isChatMember = (chat: Chat, userId: string) => chat.user_id === userId || (chat.participants ?? []).includes(userId);

export function adminMayReadChat(chat: Chat, adminId: string, calls: { chat_id: string | null }[]): boolean {
  return chat.type === "support" || chat.type === "group" || isChatMember(chat, adminId) || calls.some((call) => call.chat_id === chat.id);
}
/** Projeto sem desenvolvedor é feito pela própria Susanoo: a conversa já é com a equipe. */
export function adminMayReadProject(project: Project, adminId: string, calls: { project_id: string | null }[]): boolean {
  return !project.developer_id || project.developer_id === adminId || project.client_id === adminId || calls.some((call) => call.project_id === project.id);
}
