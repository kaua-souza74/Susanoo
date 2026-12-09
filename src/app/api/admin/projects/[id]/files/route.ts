import { NextRequest, NextResponse } from "next/server";
import { authorizeAdminRequest, getAdminServiceClient, isValidUUID } from "@/lib/admin/server";

const PRIVATE = "project_files_private";
const LEGACY = "project_files";
const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };

export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await authorizeAdminRequest(request);
  if (!auth.authorized) return auth.response;
  const { id } = await context.params;
  if (!isValidUUID(id)) return NextResponse.json({ error: "Projeto inválido." }, { status: 400, headers });
  const name = request.nextUrl.searchParams.get("name");
  const bucket = request.nextUrl.searchParams.get("bucket");
  if ((name !== null || bucket !== null) && (!name || name.length > 255 || /[\\/]/.test(name) || name.includes("..") || ![PRIVATE, LEGACY].includes(bucket ?? ""))) {
    return NextResponse.json({ error: "Arquivo inválido." }, { status: 400, headers });
  }
  try {
    const client = getAdminServiceClient();
    const project = await client.from("projects").select("id").eq("id", id).maybeSingle();
    if (project.error) throw new Error("project_lookup_failed");
    if (!project.data) return NextResponse.json({ error: "Projeto não encontrado." }, { status: 404, headers });
    if (name && bucket) {
      const { data, error } = await client.storage.from(bucket).download(`${id}/${name}`);
      if (error || !data) return NextResponse.json({ error: "Não foi possível ler o arquivo." }, { status: 503, headers });
      return new Response(data, { headers: { ...headers, "Content-Type": "application/octet-stream", "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(name)}` } });
    }
    const files = new Map<string, { name: string; bucket: string; legacy: boolean }>();
    let uploadsAvailable = true;
    for (const source of [LEGACY, PRIVATE]) {
      for (let offset = 0; ; offset += 100) {
        const { data, error } = await client.storage.from(source).list(id, { limit: 100, offset, sortBy: { column: "name", order: "asc" } });
        if (error) {
          if (source === PRIVATE && /^bucket not found$/i.test(error.message)) { uploadsAvailable = false; break; }
          throw new Error("storage_list_failed");
        }
        for (const file of data ?? []) {
          if (!file.id) throw new Error("nested_source_requires_review");
          files.set(file.name, { name: file.name, bucket: source, legacy: source === LEGACY });
        }
        if (!data || data.length < 100) break;
      }
    }
    return NextResponse.json({ files: [...files.values()], uploadsAvailable }, { headers });
  } catch {
    return NextResponse.json({ error: "Não foi possível listar os arquivos. Verifique o Storage e a estrutura do repositório; nenhum arquivo foi alterado." }, { status: 503, headers });
  }
}
