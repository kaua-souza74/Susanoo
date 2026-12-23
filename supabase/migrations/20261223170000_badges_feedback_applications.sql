-- Selos (Equipe Susanoo e Verificado), notas recalculadas, feedback depois da compra
-- e o formulário de entrada de desenvolvedores.

-- 1. Selo da equipe. "verified" já existe; os dois só mudam pelo servidor (sem grant de update).
alter table public.profiles add column if not exists team_member boolean not null default false;
alter table public.public_profiles add column if not exists team_member boolean not null default false;

create or replace function public.sync_public_profile_cards()
returns trigger
language plpgsql
security definer
set search_path to 'pg_catalog'
as $function$
begin
  if new.deletion_requested_at is not null then
    delete from public.public_profiles where id = new.id;
    return new;
  end if;
  insert into public.public_profiles (
    id, role, name, created_at, bio, location, avatar_url, banner_url,
    skills, education, rating, reviews, verified, social_links, team_member
  ) values (
    new.id, new.role, new.name, new.created_at, new.bio, new.location,
    new.avatar_url, new.banner_url, new.skills, new.education,
    new.rating, new.reviews, new.verified, new.social_links, new.team_member
  )
  on conflict (id) do update set
    role = excluded.role, name = excluded.name, created_at = excluded.created_at,
    bio = excluded.bio, location = excluded.location, avatar_url = excluded.avatar_url,
    banner_url = excluded.banner_url, skills = excluded.skills, education = excluded.education,
    rating = excluded.rating, reviews = excluded.reviews, verified = excluded.verified,
    social_links = excluded.social_links, team_member = excluded.team_member;
  return new;
end
$function$;

drop trigger if exists profiles_sync_public_profile_cards on public.profiles;
create trigger profiles_sync_public_profile_cards
  after insert or update of role, name, created_at, bio, location, avatar_url, banner_url, skills,
    education, rating, reviews, verified, social_links, deletion_requested_at, team_member
  on public.profiles for each row execute function public.sync_public_profile_cards();

update public.public_profiles pp set team_member = p.team_member from public.profiles p where p.id = pp.id;

-- 2. Nota e número de avaliações do desenvolvedor sempre em dia.
create or replace function public.refresh_developer_rating(p_dev uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.profiles p set
    rating = coalesce(s.avg_rating, 0),
    reviews = coalesce(s.total, 0)
  from (
    select round(avg(r.rating)::numeric, 2) as avg_rating, count(*)::int as total
    from public.reviews r
    left join public.marketplace_templates t on t.id = r.template_id
    where coalesce(r.developer_id, t.dev_id) = p_dev
  ) s
  where p.id = p_dev;
$$;

create or replace function public.reviews_refresh_rating()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  row_ record := coalesce(new, old);
  dev uuid;
begin
  dev := row_.developer_id;
  if dev is null and row_.template_id is not null then
    select t.dev_id into dev from public.marketplace_templates t where t.id = row_.template_id;
  end if;
  if dev is not null then perform public.refresh_developer_rating(dev); end if;
  return null;
end;
$$;

drop trigger if exists reviews_refresh_rating on public.reviews;
create trigger reviews_refresh_rating after insert or delete on public.reviews
  for each row execute function public.reviews_refresh_rating();

revoke all on function public.refresh_developer_rating(uuid) from public, anon, authenticated;

-- 3. Critérios do selo Verificado (o admin decide; o painel mostra o progresso).
create or replace function public.developer_badge_progress(p_dev uuid)
returns table (sales int, rating numeric, reviews int, refunds_90d int, account_days int, profile_complete boolean, eligible boolean)
language sql
stable
security definer
set search_path = ''
as $$
  with s as (
    select
      (select count(*)::int from public.marketplace_purchases m where m.dev_id = p_dev and m.status = 'completed') as sales,
      coalesce(p.rating, 0) as rating,
      coalesce(p.reviews, 0) as reviews,
      (select count(*)::int from public.marketplace_purchases m
        where m.dev_id = p_dev and m.status = 'refunded' and m.created_at > now() - interval '90 days') as refunds_90d,
      greatest(0, extract(day from now() - p.created_at))::int as account_days,
      (p.avatar_url is not null and coalesce(length(p.bio), 0) >= 20) as profile_complete
    from public.profiles p where p.id = p_dev
  )
  select s.*, (s.sales >= 5 and s.rating >= 4.5 and s.reviews >= 3 and s.refunds_90d = 0
               and s.account_days >= 30 and s.profile_complete) as eligible
  from s
  where p_dev = (select auth.uid())
     or coalesce(((select auth.jwt()) -> 'app_metadata' ->> 'is_admin')::boolean, false);
$$;

revoke all on function public.developer_badge_progress(uuid) from public, anon;
grant execute on function public.developer_badge_progress(uuid) to authenticated;

-- 4. Feedback depois da compra: atendimento no chat, suporte da Susanoo e a experiência.
-- Só quem enviou e a equipe leem.
create table if not exists public.service_feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  project_id uuid references public.projects(id) on delete set null,
  developer_id uuid references auth.users(id) on delete set null,
  chat_rating smallint check (chat_rating between 1 and 5),
  support_rating smallint check (support_rating between 1 and 5),
  recommend boolean,
  comment text check (char_length(comment) <= 2000),
  created_at timestamptz not null default now(),
  unique (user_id, project_id)
);
alter table public.service_feedback enable row level security;

create policy service_feedback_insert_own on public.service_feedback for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and (project_id is null or exists (
      select 1 from public.projects p where p.id = project_id and p.client_id = (select auth.uid())))
  );
create policy service_feedback_select_own on public.service_feedback for select to authenticated
  using (user_id = (select auth.uid()) or coalesce(((select auth.jwt()) -> 'app_metadata' ->> 'is_admin')::boolean, false));

revoke all on public.service_feedback from anon, authenticated;
grant select, insert on public.service_feedback to authenticated;

-- 5. Formulário de entrada de desenvolvedores (análise antes de liberar a conta).
create table if not exists public.developer_applications (
  user_id uuid primary key references auth.users(id) on delete cascade default auth.uid(),
  portfolio_url text not null check (portfolio_url ~ '^https?://' and char_length(portfolio_url) <= 300),
  project1_url text not null check (project1_url ~ '^https?://' and char_length(project1_url) <= 300),
  project2_url text not null check (project2_url ~ '^https?://' and char_length(project2_url) <= 300),
  specialty text not null check (char_length(specialty) between 2 and 120),
  whatsapp text not null check (whatsapp ~ '^[0-9]{10,13}$'),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  feedback text,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);
alter table public.developer_applications enable row level security;

create policy developer_applications_insert_own on public.developer_applications for insert to authenticated
  with check (user_id = (select auth.uid()) and status = 'pending');
create policy developer_applications_update_own_pending on public.developer_applications for update to authenticated
  using (user_id = (select auth.uid()) and status <> 'approved')
  with check (user_id = (select auth.uid()) and status = 'pending');
create policy developer_applications_select on public.developer_applications for select to authenticated
  using (user_id = (select auth.uid()) or coalesce(((select auth.jwt()) -> 'app_metadata' ->> 'is_admin')::boolean, false));

revoke all on public.developer_applications from anon, authenticated;
grant select, insert on public.developer_applications to authenticated;
grant update (portfolio_url, project1_url, project2_url, specialty, whatsapp, status) on public.developer_applications to authenticated;
