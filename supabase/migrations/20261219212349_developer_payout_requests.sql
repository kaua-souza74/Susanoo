-- Pedidos de saque do desenvolvedor. Só o servidor (service role) escreve; cada um lê os próprios.
create table if not exists public.developer_payout_requests (
  id uuid primary key default gen_random_uuid(),
  dev_id uuid not null references public.profiles(id) on delete cascade,
  amount_cents integer not null check (amount_cents > 0),
  status text not null default 'requested' check (status in ('requested', 'paid', 'rejected')),
  payout_id uuid references public.developer_payouts(id) on delete set null,
  review_note text,
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);
create index if not exists developer_payout_requests_dev_idx on public.developer_payout_requests (dev_id, created_at desc);
create index if not exists developer_payout_requests_payout_idx on public.developer_payout_requests (payout_id);
-- Um pedido aberto por vez.
create unique index if not exists developer_payout_requests_one_open
  on public.developer_payout_requests (dev_id) where status = 'requested';
-- O mesmo comprovante não pode ser registrado duas vezes para o mesmo desenvolvedor.
create unique index if not exists developer_payouts_reference_key
  on public.developer_payouts (dev_id, reference) where status = 'paid' and reference is not null;

alter table public.developer_payout_requests enable row level security;
revoke all on table public.developer_payout_requests from public, anon, authenticated;
grant select on table public.developer_payout_requests to authenticated;
grant all on table public.developer_payout_requests to service_role;

drop policy if exists developer_payout_requests_owner_read on public.developer_payout_requests;
create policy developer_payout_requests_owner_read
  on public.developer_payout_requests for select to authenticated
  using (dev_id = (select auth.uid()));

-- Registrar o Pix fecha o pedido aberto na mesma transação.
create or replace function public.close_payout_request_on_payout()
 returns trigger
 language plpgsql
 set search_path to ''
as $function$
begin
  update public.developer_payout_requests
     set status = 'paid', payout_id = new.id, resolved_at = now()
   where dev_id = new.dev_id and status = 'requested';
  return null;
end $function$;
revoke execute on function public.close_payout_request_on_payout() from public, anon, authenticated;

drop trigger if exists close_payout_request_on_payout on public.developer_payouts;
create trigger close_payout_request_on_payout
  after insert on public.developer_payouts
  for each row when (new.status = 'paid')
  execute function public.close_payout_request_on_payout();
