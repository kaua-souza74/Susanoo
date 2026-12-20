import "server-only";
import { createHash } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { NextRequest, NextResponse } from "next/server";
import { authorizeAdminRequest, getAdminServiceClient, isValidUUID } from "@/lib/admin/server";
import { projectMaterial, requestMaterial } from "@/lib/ai-summary/material";
import { generateSummary, isSummaryConfigured, SummaryError } from "@/lib/ai-summary/model";
import { isSameOriginRequest } from "@/lib/request-origin";

export const runtime = "nodejs";
export const maxDuration = 60;

const COOLDOWN_MS = 60_000;
const COLUMNS = "content,model,updated_at,source_hash";
const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

type Target = { column: "project_id" | "request_id"; id: string };

function readTarget(project: unknown, request: unknown): Target {
  if (typeof project === "string" && isValidUUID(project) && request == null) return { column: "project_id", id: project };
  if (typeof request === "string" && isValidUUID(request) && project == null) return { column: "request_id", id: request };
  throw new SummaryError("Projeto ou pedido inválido.", 400);
}

/** Admin entra pelo cookie do painel e vê tudo. Com Bearer, só o desenvolvedor responsável pelo projeto. */
async function authorize(request: NextRequest, target: Target): Promise<string> {
  const bearer = /^Bearer[ \t]+([^\s,]+)$/i.exec(request.headers.get("authorization") ?? "")?.[1];
  if (!bearer) {
    const admin = await authorizeAdminRequest(request);
    if (!admin.authorized || !admin.userId) throw new SummaryError("Você não tem acesso a este resumo.", 403);
    return admin.userId;
  }
  if (request.method !== "GET" && !isSameOriginRequest(request)) throw new SummaryError("Origem da ação inválida.", 403);
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new SummaryError("Autenticação indisponível.", 503);
  const { data, error } = await createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } }).auth.getUser(bearer);
  if (error || !data.user) throw new SummaryError("Sessão inválida ou expirada.", 401);
  if (target.column === "project_id") {
    const { data: project, error: projectError } = await getAdminServiceClient().from("projects").select("developer_id").eq("id", target.id).maybeSingle();
    if (projectError) throw new SummaryError("Não foi possível conferir o acesso ao projeto.", 503);
    if (project?.developer_id && project.developer_id === data.user.id) return data.user.id;
  }
  throw new SummaryError("Você não tem acesso a este resumo.", 403);
}

async function readStored(target: Target) {
  const { data, error } = await getAdminServiceClient().from("ai_summaries").select(COLUMNS).eq(target.column, target.id).maybeSingle();
  if (error) throw new SummaryError("Não foi possível carregar o resumo.", 503);
  return data;
}
const visible = (row: { content: unknown; model: string; updated_at: string } | null) => (row ? { content: row.content, model: row.model, updated_at: row.updated_at } : null);

function failure(error: unknown) {
  if (error instanceof SummaryError) return reply({ error: error.message }, error.status);
  console.error(JSON.stringify({ stage: "ai_summary", reason: error instanceof Error ? error.name : "unknown" }));
  return reply({ error: "Não foi possível concluir o resumo." }, 500);
}

export async function GET(request: NextRequest) {
  try {
    const target = readTarget(request.nextUrl.searchParams.get("project"), request.nextUrl.searchParams.get("request"));
    await authorize(request, target);
    return reply({ summary: visible(await readStored(target)), enabled: isSummaryConfigured() });
  } catch (error) { return failure(error); }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => null) as { project?: unknown; request?: unknown } | null;
    const target = readTarget(body?.project, body?.request);
    const userId = await authorize(request, target);
    const db = getAdminServiceClient();

    const { data: subject, error } = target.column === "project_id"
      ? await db.from("projects").select("id,name,description,client_id,developer_id").eq("id", target.id).maybeSingle()
      : await db.from("custom_site_requests").select("id,project_name,business_type,description,requirements,budget_range,desired_deadline,reference_url,chat_id,client_id,preferred_developer_id").eq("id", target.id).maybeSingle();
    if (error) throw new SummaryError("Não foi possível carregar o projeto.", 503);
    if (!subject) throw new SummaryError("Projeto ou pedido não encontrado.", 404);

    const material = target.column === "project_id"
      ? await projectMaterial(db, subject as Parameters<typeof projectMaterial>[1])
      : await requestMaterial(db, subject as Parameters<typeof requestMaterial>[1]);
    if (!material) throw new SummaryError("Ainda não há conversa, descrição ou marcação para resumir.", 422);

    // Sem novidade no material, devolve o que já existe e não gasta a cota.
    const hash = createHash("sha256").update(material).digest("hex");
    const stored = await readStored(target);
    if (stored?.source_hash === hash) return reply({ summary: visible(stored), unchanged: true });
    if (stored && Date.now() - Date.parse(stored.updated_at) < COOLDOWN_MS) throw new SummaryError("Este resumo acabou de ser feito. Espere um minuto para atualizar.", 429);

    const generated = await generateSummary(material);
    const { data: saved, error: saveError } = await db.from("ai_summaries")
      .upsert({ [target.column]: target.id, ...generated, source_hash: hash, created_by: userId, updated_at: new Date().toISOString() }, { onConflict: target.column })
      .select(COLUMNS).single();
    if (saveError) throw new SummaryError("O resumo foi gerado, mas não conseguimos salvar. Tente novamente.", 503);
    return reply({ summary: visible(saved) });
  } catch (error) { return failure(error); }
}
