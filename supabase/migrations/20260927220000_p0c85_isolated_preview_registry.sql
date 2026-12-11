-- P0-C8.5 local preparation: keep non-production Vercel preview URLs private.
-- Admin-only server routes are the sole readers/writers. No deployment runs here.

create table if not exists public.p0c85_project_previews (
  project_id uuid primary key references public.projects(id) on delete cascade,
  preview_url text not null check (preview_url ~ '^https://[a-zA-Z0-9.-]+\.vercel\.app(/.*)?$'),
  updated_at timestamptz not null default now()
);
alter table public.p0c85_project_previews enable row level security;
revoke all on public.p0c85_project_previews from public, anon, authenticated;
grant select, insert, update, delete on public.p0c85_project_previews to service_role;

comment on table public.p0c85_project_previews is
  'Admin-only registry for isolated Vercel preview deployments; never select from public project queries.';
