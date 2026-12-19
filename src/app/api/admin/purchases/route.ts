import { NextRequest, NextResponse } from "next/server";
import { authorizeAdminRequest, getAdminServiceClient, isValidUUID } from "@/lib/admin/server";

const NO_STORE = { "Cache-Control": "private, no-store" };
const STATUSES = new Set(["approved", "pending", "rejected", "cancelled"]);
const PAGE_SIZE = 50;

type OrderRow = {
  id: string;
  user_id: string;
  service_id: string | null;
  amount_cents: number;
  currency: string;
  provider: string;
  provider_order_id: string | null;
  external_reference: string | null;
  payment_method: string | null;
  status: string;
  provider_status: string | null;
  status_detail: string | null;
  created_at: string;
  approved_at: string | null;
  fulfilled_at: string | null;
  items: { id: string; template_id: string | null; dev_id: string | null; name: string; amount_cents: number }[] | null;
};

/**
 * Lista pedidos de pagamento para o suporte. Busca por nome ou e-mail do cliente,
 * ID do pedido, ID do cliente ou ID do pagamento no Mercado Pago.
 */
export async function GET(request: NextRequest) {
  const auth = await authorizeAdminRequest(request);
  if (!auth.authorized || auth.response) return auth.response;

  const params = request.nextUrl.searchParams;
  const q = (params.get("q") ?? "").trim().slice(0, 120);
  const status = params.get("status") ?? "";
  const page = Math.max(0, Math.min(200, Number.parseInt(params.get("page") ?? "0", 10) || 0));

  try {
    const db = getAdminServiceClient();
    let query = db.from("payment_orders")
      .select("id,user_id,service_id,amount_cents,currency,provider,provider_order_id,external_reference,payment_method,status,provider_status,status_detail,created_at,approved_at,fulfilled_at,items:payment_order_items(id,template_id,dev_id,name,amount_cents)", { count: "exact" })
      .order("created_at", { ascending: false })
      .range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1);

    if (STATUSES.has(status)) query = query.eq("status", status);

    if (q) {
      if (isValidUUID(q)) {
        query = query.or(`id.eq.${q},user_id.eq.${q},checkout_session_id.eq.${q}`);
      } else {
        // Nome/e-mail do cliente → ids; e também o ID ou a referência do Mercado Pago.
        const safe = q.replace(/[%_,()\\]/g, " ").trim();
        const { data: people, error: peopleError } = await db.from("profiles")
          .select("id").or(`name.ilike.%${safe}%,email.ilike.%${safe}%`).limit(200);
        if (peopleError) return NextResponse.json({ error: "Não foi possível buscar clientes." }, { status: 500 });
        const ids = (people ?? []).map((p) => p.id as string);
        const filters = [`provider_order_id.eq.${safe}`, `external_reference.eq.${safe}`];
        if (ids.length) filters.push(`user_id.in.(${ids.join(",")})`);
        query = query.or(filters.join(","));
      }
    }

    const { data, error, count } = await query;
    if (error) return NextResponse.json({ error: "Não foi possível carregar as compras." }, { status: 500 });
    const orders = (data ?? []) as unknown as OrderRow[];

    const personIds = new Set<string>();
    for (const order of orders) {
      personIds.add(order.user_id);
      for (const item of order.items ?? []) if (item.dev_id) personIds.add(item.dev_id);
    }
    const people = new Map<string, { name: string | null; email: string | null; role: string | null; deleted: boolean }>();
    if (personIds.size) {
      const { data: rows } = await db.from("profiles").select("id,name,email,role,deleted_at").in("id", [...personIds]);
      for (const row of rows ?? []) people.set(row.id, { name: row.name, email: row.email, role: row.role, deleted: Boolean(row.deleted_at) });
    }

    const result = orders.map((order) => ({
      ...order,
      customer: people.get(order.user_id) ?? null,
      items: (order.items ?? []).map((item) => ({ ...item, developer: item.dev_id ? people.get(item.dev_id) ?? null : null })),
    }));

    return NextResponse.json({ orders: result, total: count ?? result.length, page, pageSize: PAGE_SIZE }, { headers: NO_STORE });
  } catch {
    return NextResponse.json({ error: "Não foi possível carregar as compras." }, { status: 500 });
  }
}
