import { NextRequest, NextResponse } from "next/server";
import { authorizeAdminRequest, getAdminServiceClient } from "@/lib/admin/server";
import {
  SUPPORT_AVATAR_BUCKET,
  SUPPORT_AVATAR_FOLDER,
  SUPPORT_AVATAR_MAX_BYTES,
  SUPPORT_AVATAR_PREFIX,
  SUPPORT_AVATAR_TYPES,
} from "@/lib/branding/support-avatar";

function matchesSignature(bytes: Uint8Array, type: string) {
  if (type === "image/png") return bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
  if (type === "image/jpeg") return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (type === "image/webp") {
    const ascii = (start: number, end: number) => String.fromCharCode(...bytes.slice(start, end));
    return ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP";
  }
  return false;
}

async function listExisting() {
  const supabase = getAdminServiceClient();
  const { data } = await supabase.storage.from(SUPPORT_AVATAR_BUCKET).list(SUPPORT_AVATAR_FOLDER, { search: SUPPORT_AVATAR_PREFIX, limit: 100 });
  return (data ?? []).filter(item => item.name.startsWith(SUPPORT_AVATAR_PREFIX)).map(item => `${SUPPORT_AVATAR_FOLDER}/${item.name}`);
}

export async function POST(request: NextRequest) {
  const auth = await authorizeAdminRequest(request);
  if (!auth.authorized || auth.response) return auth.response;

  try {
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) return NextResponse.json({ error: "Envie uma imagem." }, { status: 400 });

    const ext = SUPPORT_AVATAR_TYPES[file.type];
    if (!ext) return NextResponse.json({ error: "Use JPEG, PNG ou WebP." }, { status: 415 });
    if (file.size > SUPPORT_AVATAR_MAX_BYTES) return NextResponse.json({ error: "A imagem deve ter até 2 MB." }, { status: 413 });

    const bytes = new Uint8Array(await file.arrayBuffer());
    if (!matchesSignature(bytes, file.type)) return NextResponse.json({ error: "Arquivo de imagem inválido." }, { status: 415 });

    const previous = await listExisting();
    const path = `${SUPPORT_AVATAR_FOLDER}/${SUPPORT_AVATAR_PREFIX}${Date.now()}.${ext}`;
    const supabase = getAdminServiceClient();
    const { error } = await supabase.storage.from(SUPPORT_AVATAR_BUCKET).upload(path, bytes, {
      contentType: file.type,
      cacheControl: "31536000",
      upsert: false,
    });
    if (error) return NextResponse.json({ error: "Não foi possível salvar a imagem." }, { status: 500 });

    if (previous.length) await supabase.storage.from(SUPPORT_AVATAR_BUCKET).remove(previous);

    const url = supabase.storage.from(SUPPORT_AVATAR_BUCKET).getPublicUrl(path).data.publicUrl;
    return NextResponse.json({ url }, { status: 200 });
  } catch {
    return NextResponse.json({ error: "Erro interno no servidor" }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  const auth = await authorizeAdminRequest(request);
  if (!auth.authorized || auth.response) return auth.response;

  try {
    const existing = await listExisting();
    if (existing.length) {
      const { error } = await getAdminServiceClient().storage.from(SUPPORT_AVATAR_BUCKET).remove(existing);
      if (error) return NextResponse.json({ error: "Não foi possível remover a imagem." }, { status: 500 });
    }
    return NextResponse.json({ url: null }, { status: 200 });
  } catch {
    return NextResponse.json({ error: "Erro interno no servidor" }, { status: 500 });
  }
}
