-- Resumo de IA por projeto ou pedido sob medida. Só o servidor lê e grava (sem políticas de RLS):
-- a rota /api/ai-summary confere se a pessoa é admin ou o desenvolvedor do projeto.
create table public.ai_summaries (
  id uuid primary key default gen_random_uuid(),
  project_id uuid unique references public.projects(id) on delete cascade,
  request_id uuid unique references public.custom_site_requests(id) on delete cascade,
  content jsonb not null,
  model text not null,
  source_hash text not null,
  created_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  constraint ai_summaries_one_subject check (num_nonnulls(project_id, request_id) = 1)
);
create index on public.ai_summaries(created_by);
alter table public.ai_summaries enable row level security;
revoke all on table public.ai_summaries from anon, authenticated;
grant select, insert, update, delete on table public.ai_summaries to service_role;
