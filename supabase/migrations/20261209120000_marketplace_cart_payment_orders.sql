-- Checkout real do carrinho do marketplace via Mercado Pago.
-- Cada payment_order do tipo "marketplace-cart" guarda os anúncios cobrados,
-- com o preço calculado no servidor no momento da criação do pedido.

alter table public.payment_orders
  add column if not exists fulfilled_at timestamptz;

create table if not exists public.payment_order_items (
  id uuid primary key default gen_random_uuid(),
  payment_order_id uuid not null references public.payment_orders(id) on delete restrict,
  template_id uuid references public.marketplace_templates(id) on delete set null,
  dev_id uuid references auth.users(id) on delete set null,
  name text not null check (char_length(name) between 1 and 300),
  amount_cents bigint not null check (amount_cents > 0),
  created_at timestamptz not null default now(),
  constraint payment_order_items_order_template_key unique (payment_order_id, template_id)
);

alter table public.payment_order_items enable row level security;
revoke all on public.payment_order_items from anon, authenticated;
grant select, insert, update, delete on public.payment_order_items to service_role;

alter table public.marketplace_purchases
  add column if not exists payment_order_id uuid references public.payment_orders(id) on delete set null;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'marketplace_purchases_payment_order_template_key'
  ) then
    alter table public.marketplace_purchases
      add constraint marketplace_purchases_payment_order_template_key
      unique (payment_order_id, template_id);
  end if;
end $$;
