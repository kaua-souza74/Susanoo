-- Resultado da verificação de segurança de cada site enviado ao Marketplace.
-- Só o servidor lê e grava (sem políticas de RLS): as rotas de admin conferem a permissão.
create table public.template_security_scans (
  template_id uuid primary key references public.marketplace_templates(id) on delete cascade,
  status text not null check (status in ('running', 'done', 'failed')),
  verdict text check (verdict in ('passed', 'attention', 'blocked', 'incomplete')),
  findings jsonb not null default '[]'::jsonb,
  notes jsonb not null default '[]'::jsonb,
  file_fingerprint text,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  override_reason text check (char_length(override_reason) between 10 and 500),
  overridden_by uuid references auth.users(id) on delete set null,
  overridden_at timestamptz,
  constraint template_security_scans_done_has_verdict check (status <> 'done' or verdict is not null)
);
create index on public.template_security_scans(overridden_by);
alter table public.template_security_scans enable row level security;
revoke all on table public.template_security_scans from anon, authenticated;
grant select, insert, update, delete on table public.template_security_scans to service_role;
