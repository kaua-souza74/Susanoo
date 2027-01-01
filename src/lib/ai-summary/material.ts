import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { SummaryError } from "./model";
import { redact } from "./redact";

const MAX_CHARS = 60_000;
const MAX_MESSAGES = 400;

type Message = { user_id: string | null; content: string | null; created_at: string };
type People = { client: string | null; developer: string | null };

function check<T>(result: { data: T | null; error: unknown }): T | null {
  if (result.error) throw new SummaryError("Não foi possível ler os dados do projeto. Tente novamente.", 503);
  return result.data;
}

const field = (label: string, value: unknown) => (typeof value === "string" && value.trim() ? `${label}: ${redact(value.trim())}` : null);
const section = (title: string, lines: (string | null)[]) => {
  const filled = lines.filter(Boolean);
  return filled.length ? `## ${title}\n${filled.join("\n")}` : null;
};

/** As mensagens mais novas têm prioridade; nomes viram papéis. */
function conversation(messages: Message[], people: People, budget: number): string[] {
  const lines: string[] = [];
  let used = 0;
  for (const message of messages) {
    const content = redact((message.content ?? "").trim()).slice(0, 4000);
    if (!content) continue;
    const who = message.user_id && message.user_id === people.client ? "Cliente" : message.user_id && message.user_id === people.developer ? "Desenvolvedor" : "Equipe";
    const line = `[${message.created_at.slice(0, 10)}] ${who}: ${content}`;
    if (used + line.length > budget) break;
    used += line.length;
    lines.push(line);
  }
  return lines.reverse();
}

async function messagesOf(db: SupabaseClient, column: "project_id" | "chat_id", ids: string[]): Promise<Message[]> {
  if (!ids.length) return [];
  return check(await db.from("messages").select("user_id,content,created_at").in(column, ids).order("created_at", { ascending: false }).limit(MAX_MESSAGES)) ?? [];
}

/**
 * Material do projeto: só o que o cliente e o desenvolvedor já veem em comum.
 * A conversa do cliente com o suporte fica de fora de propósito, porque o desenvolvedor lê este resumo.
 */
export async function projectMaterial(db: SupabaseClient, project: { id: string; name: string | null; description: string | null; client_id: string | null; developer_id: string | null }): Promise<string> {
  const people = { client: project.client_id, developer: project.developer_id };
  const [channel, direct, markersResult, tasksResult] = await Promise.all([
    messagesOf(db, "project_id", [project.id]),
    (async () => {
      if (!people.client || !people.developer) return [];
      const chats = check(await db.from("chats").select("id").eq("type", "dm").contains("participants", [people.client, people.developer])) ?? [];
      return messagesOf(db, "chat_id", chats.map((chat) => String(chat.id)));
    })(),
    db.from("customization_markers").select("comment,status,created_at").eq("project_id", project.id).order("created_at", { ascending: false }).limit(200),
    db.from("tasks").select("title,status").eq("project_id", project.id).limit(100),
  ]);
  const markers = (check(markersResult) ?? []).filter((marker) => marker.comment?.trim());
  const tasks = check(tasksResult) ?? [];
  if (!project.description?.trim() && !channel.length && !direct.length && !markers.length) return "";
  return assemble([
    section("Projeto", [field("Nome", project.name), field("Descrição", project.description)]),
    section("Marcações do cliente no site", markers.map((marker) => `- (${marker.status === "done" ? "concluída" : "pendente"}) ${redact(marker.comment).slice(0, 2000)}`)),
    section("Tarefas da equipe", tasks.map((task) => `- (${task.status === "done" ? "feita" : "aberta"}) ${redact(String(task.title ?? "")).slice(0, 300)}`)),
  ], [
    ["Conversa do projeto", channel],
    ["Conversa direta entre cliente e desenvolvedor (pode citar outros projetos)", direct],
  ], people);
}

/** Material de um pedido sob medida. Só admins leem; a conversa entra apenas quando a equipe pode lê-la. */
export async function requestMaterial(db: SupabaseClient, request: { project_name: string; business_type: string | null; description: string | null; requirements: string | null; budget_range: string | null; desired_deadline: string | null; reference_url: string | null; chat_id: string | null; client_id: string | null; preferred_developer_id: string | null }, mayReadChat: boolean): Promise<string> {
  const people = { client: request.client_id, developer: request.preferred_developer_id };
  const messages = await messagesOf(db, "chat_id", request.chat_id && mayReadChat ? [request.chat_id] : []);
  return assemble([
    section("Pedido de site sob medida", [
      field("Nome", request.project_name), field("Tipo de negócio", request.business_type), field("Descrição", request.description),
      field("Recursos desejados", request.requirements), field("Faixa de orçamento", request.budget_range),
      field("Prazo desejado", request.desired_deadline), field("Site de referência", request.reference_url),
    ]),
  ], [["Conversa com o cliente (pode citar outros assuntos)", messages]], people);
}

function assemble(sections: (string | null)[], conversations: [string, Message[]][], people: People): string {
  const base = sections.filter(Boolean).join("\n\n").slice(0, MAX_CHARS / 2);
  const active = conversations.filter(([, messages]) => messages.length);
  const budget = Math.floor((MAX_CHARS - base.length) / Math.max(1, active.length));
  return [base, ...active.map(([title, messages]) => section(title, conversation(messages, people, budget)))].filter(Boolean).join("\n\n");
}
