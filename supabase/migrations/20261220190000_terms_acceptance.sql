-- Aceite dos termos registrado em cada pedido do marketplace (versão e horário).
alter table public.payment_orders
  add column if not exists terms_version text,
  add column if not exists terms_accepted_at timestamptz;
