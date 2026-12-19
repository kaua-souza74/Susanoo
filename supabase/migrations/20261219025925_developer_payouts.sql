-- Recebimentos do desenvolvedor (modelo B: a Susanoo recebe o pagamento e repassa por Pix).
-- Os dados de recebimento contêm CPF/CNPJ e chave Pix: só o servidor (service role) escreve,
-- e cada desenvolvedor lê apenas os próprios.

create table if not exists public.developer_payout_accounts (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  holder_name text not null check (char_length(holder_name) between 3 and 120),
  document_type text not null check (document_type in ('cpf', 'cnpj')),
  document text not null check (document ~ '^[0-9]{11}$|^[0-9]{14}$'),
  pix_key_type text not null check (pix_key_type in ('cpf', 'cnpj', 'email', 'phone', 'random')),
  pix_key text not null check (char_length(pix_key) between 3 and 140),
  status text not null default 'pending' check (status in ('pending', 'verified', 'rejected')),
  review_note text,
  accepted_terms_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Repasses feitos pela equipe. Cada linha é um Pix enviado ao desenvolvedor.
create table if not exists public.developer_payouts (
  id uuid primary key default gen_random_uuid(),
  dev_id uuid not null references public.profiles(id) on delete restrict,
  amount_cents integer not null check (amount_cents > 0),
  status text not null default 'paid' check (status in ('paid', 'reversed')),
  reference text,
  note text,
  paid_at timestamptz not null default now(),
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);
create index if not exists developer_payouts_dev_idx on public.developer_payouts (dev_id, paid_at desc);
create index if not exists developer_payouts_created_by_idx on public.developer_payouts (created_by);

alter table public.developer_payout_accounts enable row level security;
alter table public.developer_payouts enable row level security;

revoke all on table public.developer_payout_accounts from public, anon, authenticated;
revoke all on table public.developer_payouts from public, anon, authenticated;
grant select on table public.developer_payout_accounts to authenticated;
grant select on table public.developer_payouts to authenticated;

drop policy if exists developer_payout_accounts_owner_read on public.developer_payout_accounts;
create policy developer_payout_accounts_owner_read
  on public.developer_payout_accounts for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists developer_payouts_owner_read on public.developer_payouts;
create policy developer_payouts_owner_read
  on public.developer_payouts for select to authenticated
  using (dev_id = (select auth.uid()));
