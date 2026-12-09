import { NextRequest, NextResponse } from "next/server";
import { authorizeAdminRequest, getAdminServiceClient } from "@/lib/admin/server";

export async function GET(request: NextRequest) {
  const auth = await authorizeAdminRequest(request);
  if (!auth.authorized) return auth.response;
  try {
    const { data, error } = await getAdminServiceClient().from("chats")
      .select("id,name,type,user_id,participants,is_pinned,created_at").order("created_at", { ascending: false });
    if (error) return NextResponse.json({ error: "Não foi possível carregar as conversas administrativas." }, { status: 503 });
    return NextResponse.json({ chats: data ?? [] }, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return NextResponse.json({ error: "Não foi possível carregar as conversas administrativas." }, { status: 500 });
  }
}
