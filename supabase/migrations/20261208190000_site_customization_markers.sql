-- Personalização pós-compra: capturas da prévia e marcações do cliente.
-- Aplicada em produção via MCP em 2026-12-08.

create or replace function public.is_project_member(p_project uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.projects p where p.id = p_project and (p.client_id = auth.uid() or p.developer_id = auth.uid()))
      or public.is_susanoo_admin();
$$;
revoke all on function public.is_project_member(uuid) from public;
grant execute on function public.is_project_member(uuid) to authenticated;

create table public.customization_captures (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  page_url text not null,
  image_path text not null,
  width integer,
  height integer,
  created_at timestamptz not null default now()
);
create index on public.customization_captures(project_id, created_at);
alter table public.customization_captures enable row level security;
create policy "members read captures" on public.customization_captures for select to authenticated using (public.is_project_member(project_id));

create table public.customization_markers (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  capture_id uuid not null references public.customization_captures(id) on delete cascade,
  author_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  kind text not null check (kind in ('pin','circle','rect','pen','text')),
  geometry jsonb not null,
  color text not null default '#ef4444' check (color ~ '^#[0-9a-fA-F]{6}$'),
  comment text not null default '' check (char_length(comment) <= 2000),
  attachments jsonb not null default '[]'::jsonb check (jsonb_typeof(attachments) = 'array' and jsonb_array_length(attachments) <= 6),
  status text not null default 'open' check (status in ('open','done')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.customization_markers(project_id, created_at);
alter table public.customization_markers enable row level security;
create policy "members read markers" on public.customization_markers for select to authenticated using (public.is_project_member(project_id));
create policy "members add markers" on public.customization_markers for insert to authenticated
  with check (author_id = auth.uid() and public.is_project_member(project_id)
    and exists (select 1 from public.customization_captures c where c.id = capture_id and c.project_id = customization_markers.project_id));
create policy "members update markers" on public.customization_markers for update to authenticated
  using (public.is_project_member(project_id)) with check (public.is_project_member(project_id));
create policy "authors delete markers" on public.customization_markers for delete to authenticated
  using (author_id = auth.uid() or public.is_susanoo_admin());

create or replace function public.customization_markers_guard()
returns trigger language plpgsql set search_path = public as $$
begin
  new.updated_at := now();
  new.project_id := old.project_id; new.capture_id := old.capture_id; new.author_id := old.author_id;
  -- Quem não é autor só pode mudar o status (ex.: o desenvolvedor marcando como feito).
  if auth.uid() is distinct from old.author_id and not public.is_susanoo_admin() then
    new.kind := old.kind; new.geometry := old.geometry; new.color := old.color; new.comment := old.comment; new.attachments := old.attachments;
  end if;
  return new;
end $$;
create trigger customization_markers_guard before update on public.customization_markers for each row execute function public.customization_markers_guard();

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('customization_files', 'customization_files', false, 10485760, array['image/png','image/jpeg','image/webp','image/svg+xml','application/pdf'])
on conflict (id) do nothing;

create policy "members read customization files" on storage.objects for select to authenticated
  using (bucket_id = 'customization_files' and public.is_project_member((split_part(name, '/', 1))::uuid));
create policy "members upload customization files" on storage.objects for insert to authenticated
  with check (bucket_id = 'customization_files' and split_part(name, '/', 2) = 'attachments' and public.is_project_member((split_part(name, '/', 1))::uuid));
