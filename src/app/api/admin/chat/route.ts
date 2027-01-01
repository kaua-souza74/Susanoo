import { NextRequest, NextResponse } from "next/server";
import { authorizeAdminRequest, getAdminServiceClient } from "@/lib/admin/server";
import { adminMayReadChat, openSupportCalls } from "@/lib/chat/support-access";

export async function GET(request: NextRequest) {
  const auth = await authorizeAdminRequest(request);
  if (!auth.authorized) return auth.response;
  const adminId = auth.userId!;
  try {
    const db = getAdminServiceClient();
    const [{ data, error }, calls] = await Promise.all([
      db.from("chats").select("id,name,type,user_id,participants,is_pinned,created_at").order("created_at", { ascending: false }),
      openSupportCalls(db),
    ]);
    if (error) return NextResponse.json({ error: "Não foi possível carregar as conversas administrativas." }, { status: 503 });
    return NextResponse.json({ chats: (data ?? []).filter((chat) => adminMayReadChat(chat, adminId, calls)), calls }, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return NextResponse.json({ error: "Não foi possível carregar as conversas administrativas." }, { status: 500 });
  }
}
