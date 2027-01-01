"use client";

import { RefundRequests } from "@/components/admin/RefundRequests";
import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Check, ChevronDown, Copy, CreditCard, Loader2, QrCode, Receipt, Search } from "lucide-react";
import { SelectMenu } from "@/components/ui/select-menu";

type Person = { name: string | null; email: string | null; role: string | null; deleted: boolean } | null;
type Item = { id: string; template_id: string | null; name: string; amount_cents: number; developer: Person };
type Order = {
  id: string;
  user_id: string;
  service_id: string | null;
  amount_cents: number;
  provider_order_id: string | null;
  external_reference: string | null;
  payment_method: string | null;
  status: string;
  provider_status: string | null;
  status_detail: string | null;
  created_at: string;
  approved_at: string | null;
  fulfilled_at: string | null;
  customer: Person;
  items: Item[];
};

const STATUS_OPTIONS = [
  { value: "", label: "Todos os status" },
  { value: "approved", label: "Aprovado" },
  { value: "pending", label: "Pendente" },
  { value: "rejected", label: "Recusado" },
  { value: "cancelled", label: "Cancelado" },
];

const STATUS_STYLE: Record<string, { label: string; cls: string }> = {
  approved: { label: "Aprovado", cls: "bg-emerald-500/10 text-emerald-400" },
  pending: { label: "Pendente", cls: "bg-amber-500/10 text-amber-300" },
  rejected: { label: "Recusado", cls: "bg-red-500/10 text-red-400" },
  cancelled: { label: "Cancelado", cls: "bg-foreground/[0.06] text-foreground/55" },
};

const money = (cents: number) => (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dateTime = (iso: string | null) => (iso ? new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "—");
const personLabel = (p: Person) => (p?.deleted ? "Conta excluída" : p?.name || p?.email || "Sem nome");

export default function AdminPurchasesPage() {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [orders, setOrders] = useState<Order[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(50);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const requestId = useRef(0);

  const load = useCallback(async (q: string, s: string, p: number) => {
    const id = ++requestId.current;
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ page: String(p) });
      if (q.trim()) params.set("q", q.trim());
      if (s) params.set("status", s);
      const res = await fetch(`/api/admin/purchases?${params}`);
      const result = await res.json().catch(() => ({}));
      if (id !== requestId.current) return;
      if (!res.ok) throw new Error(result.error || "Não foi possível carregar as compras.");
      setOrders(result.orders ?? []);
      setTotal(result.total ?? 0);
      setPageSize(result.pageSize ?? 50);
    } catch (err) {
      if (id === requestId.current) setError(err instanceof Error ? err.message : "Não foi possível carregar as compras.");
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, []);

  // Busca com uma pequena espera enquanto o admin digita.
  useEffect(() => {
    const t = window.setTimeout(() => void load(query, status, page), query ? 350 : 0);
    return () => window.clearTimeout(t);
  }, [query, status, page, load]);

  const pages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <div className="custom-scrollbar flex-1 overflow-y-auto bg-background px-4 py-6 text-foreground sm:px-8">
      <div className="mx-auto w-full max-w-6xl">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-3xl font-semibold tracking-tight">Compras</h1>
            <p className="mt-1 text-sm text-foreground/60">Todos os pedidos de pagamento, para tirar dúvidas de clientes e conferir estornos.</p>
          </div>
          <span className="rounded-full bg-foreground/[0.06] px-3 py-1.5 text-xs font-semibold text-foreground/70">{total} {total === 1 ? "pedido" : "pedidos"}</span>
        </div>

        <div className="mb-5 flex flex-col gap-2 sm:flex-row">
          <label className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-foreground/40" />
            <input
              value={query}
              onChange={(e) => { setQuery(e.target.value); setPage(0); }}
              placeholder="Nome ou e-mail do cliente, ID do pedido ou ID do Mercado Pago"
              aria-label="Buscar compras"
              className="h-10 w-full rounded-xl bg-surface pl-9 pr-3 text-sm outline-none ring-1 ring-surface-border transition placeholder:text-foreground/40 focus:ring-accent/50"
            />
          </label>
          <SelectMenu value={status} onChange={(v) => { setStatus(v); setPage(0); }} options={STATUS_OPTIONS} ariaLabel="Filtrar por status" className="sm:w-52" />
        </div>

        <RefundRequests />

        {error && <p role="alert" className="mb-4 rounded-xl border border-red-500/30 p-4 text-sm text-red-400">{error}</p>}

        <div className="overflow-hidden rounded-2xl bg-surface ring-1 ring-surface-border">
          <div className="hidden grid-cols-[1.4fr_1.6fr_0.8fr_0.7fr_0.8fr_24px] gap-4 border-b border-surface-border px-5 py-3 text-[11px] font-semibold uppercase tracking-wide text-foreground/45 md:grid">
            <span>Data</span><span>Cliente</span><span>Valor</span><span>Forma</span><span>Status</span><span />
          </div>

          {loading && orders.length === 0 ? (
            <div className="flex items-center justify-center gap-2 py-16 text-sm text-foreground/50"><Loader2 className="h-4 w-4 animate-spin" /> Carregando compras…</div>
          ) : orders.length === 0 ? (
            <div className="flex flex-col items-center py-16 text-center">
              <Receipt className="h-7 w-7 text-foreground/30" />
              <p className="mt-3 text-sm text-foreground/55">{query || status ? "Nenhuma compra encontrada para essa busca." : "Nenhuma compra ainda."}</p>
            </div>
          ) : (
            <ul className={`divide-y divide-surface-border transition-opacity ${loading ? "opacity-60" : ""}`}>
              {orders.map((order) => (
                <OrderRow key={order.id} order={order} open={openId === order.id} onToggle={() => setOpenId((cur) => (cur === order.id ? null : order.id))} />
              ))}
            </ul>
          )}
        </div>

        {pages > 1 && (
          <div className="mt-4 flex items-center justify-end gap-2 text-sm">
            <span className="mr-2 text-foreground/50">Página {page + 1} de {pages}</span>
            <button type="button" disabled={page === 0 || loading} onClick={() => setPage((p) => p - 1)} className="h-9 rounded-lg px-3 ring-1 ring-surface-border transition-colors hover:bg-foreground/5 disabled:opacity-40">Anterior</button>
            <button type="button" disabled={page + 1 >= pages || loading} onClick={() => setPage((p) => p + 1)} className="h-9 rounded-lg px-3 ring-1 ring-surface-border transition-colors hover:bg-foreground/5 disabled:opacity-40">Próxima</button>
          </div>
        )}
      </div>
    </div>
  );
}

function OrderRow({ order, open, onToggle }: { order: Order; open: boolean; onToggle: () => void }) {
  const st = STATUS_STYLE[order.status] ?? { label: order.status, cls: "bg-foreground/[0.06] text-foreground/60" };
  const Method = order.payment_method === "pix" ? QrCode : CreditCard;

  return (
    <li>
      <button type="button" onClick={onToggle} aria-expanded={open} className="grid w-full grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 px-5 py-4 text-left transition-colors hover:bg-foreground/[0.03] md:grid-cols-[1.4fr_1.6fr_0.8fr_0.7fr_0.8fr_24px]">
        <span className="text-sm tabular-nums text-foreground/75">{dateTime(order.created_at)}</span>
        <span className="min-w-0 md:order-none">
          <span className="block truncate text-sm font-medium">{personLabel(order.customer)}</span>
          {order.customer?.email && !order.customer.deleted && <span className="block truncate text-xs text-foreground/50">{order.customer.email}</span>}
        </span>
        <span className="text-sm font-semibold tabular-nums">{money(order.amount_cents)}</span>
        <span className="flex items-center gap-1.5 text-sm text-foreground/70"><Method className="h-3.5 w-3.5 text-foreground/45" />{order.payment_method === "pix" ? "Pix" : order.payment_method === "card" ? "Cartão" : "—"}</span>
        <span><span className={`inline-flex rounded-full px-2.5 py-1 text-[11px] font-semibold ${st.cls}`}>{st.label}</span></span>
        <ChevronDown className={`hidden h-4 w-4 text-foreground/40 transition-transform md:block ${open ? "rotate-180" : ""}`} />
      </button>

      <AnimatePresence initial={false}>
        {open && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.2 }} className="overflow-hidden">
            <div className="grid gap-5 bg-background/40 px-5 pb-5 pt-2 md:grid-cols-2">
              <div>
                <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-foreground/45">Itens</h3>
                <ul className="space-y-2">
                  {order.items.length === 0 && <li className="text-sm text-foreground/50">{order.service_id ? `Pedido avulso: ${order.service_id}` : "Sem itens registrados."}</li>}
                  {order.items.map((item) => (
                    <li key={item.id} className="flex items-start justify-between gap-3 rounded-xl bg-surface px-3 py-2.5 ring-1 ring-surface-border">
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-medium">{item.name}</span>
                        <span className="block truncate text-xs text-foreground/50">{item.developer ? `Dev: ${personLabel(item.developer)}` : "Por Susanoo"}</span>
                      </span>
                      <span className="shrink-0 text-sm tabular-nums">{money(item.amount_cents)}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-foreground/45">Detalhes</h3>
                <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
                  <Detail label="Pedido" value={order.id} copy />
                  <Detail label="Cliente (ID)" value={order.user_id} copy />
                  <Detail label="Mercado Pago" value={order.provider_order_id} copy />
                  <Detail label="Referência" value={order.external_reference} copy />
                  <Detail label="Retorno do MP" value={[order.provider_status, order.status_detail].filter(Boolean).join(" · ") || null} />
                  <Detail label="Aprovado em" value={order.approved_at ? dateTime(order.approved_at) : null} />
                  <Detail label="Entregue em" value={order.fulfilled_at ? dateTime(order.fulfilled_at) : null} />
                </dl>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </li>
  );
}

function Detail({ label, value, copy = false }: { label: string; value: string | null; copy?: boolean }) {
  const [copied, setCopied] = useState(false);
  return (
    <>
      <dt className="text-foreground/50">{label}</dt>
      <dd className="flex min-w-0 items-center gap-1.5">
        <span className="truncate font-mono text-[12px] text-foreground/80">{value || "—"}</span>
        {copy && value && (
          <button
            type="button"
            onClick={() => { void navigator.clipboard.writeText(value).then(() => { setCopied(true); window.setTimeout(() => setCopied(false), 1200); }); }}
            aria-label={`Copiar ${label}`}
            className="shrink-0 rounded p-1 text-foreground/40 transition-colors hover:bg-foreground/5 hover:text-foreground"
          >
            {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
          </button>
        )}
      </dd>
    </>
  );
}
