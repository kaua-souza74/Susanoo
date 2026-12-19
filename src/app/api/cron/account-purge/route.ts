import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { getAdminServiceClient } from "@/lib/admin/server";
import { purgeAccount } from "@/lib/account/deletion";

export const runtime = "nodejs";

function authorized(request: Request) {
  const secret = process.env.CRON_SECRET;
  const header = request.headers.get("authorization") ?? "";
  if (!secret) return false;
  const expected = Buffer.from(`Bearer ${secret}`);
  const received = Buffer.from(header);
  return expected.length === received.length && timingSafeEqual(expected, received);
}

/** Roda uma vez por dia (vercel.json) e apaga as contas cuja carência de 30 dias acabou. */
export async function GET(request: Request) {
  if (!authorized(request)) return NextResponse.json({ error: "Não autorizado" }, { status: 401 });

  const db = getAdminServiceClient();
  const { data, error } = await db.from("profiles")
    .select("id")
    .not("deletion_scheduled_for", "is", null)
    .is("deleted_at", null)
    .lte("deletion_scheduled_for", new Date().toISOString())
    .limit(50);
  if (error) return NextResponse.json({ error: "Falha ao listar contas" }, { status: 500 });

  let purged = 0;
  const failed: string[] = [];
  for (const row of data ?? []) {
    try { await purgeAccount(row.id); purged += 1; } catch { failed.push(row.id); }
  }
  return NextResponse.json({ purged, failed: failed.length });
}
