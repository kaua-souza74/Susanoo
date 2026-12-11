-- Redes sociais públicas do perfil (portfólio, instagram, facebook, linkedin, github, tiktok, youtube).
alter table public.profiles add column if not exists social_links jsonb not null default '{}'::jsonb;
alter table public.public_profiles add column if not exists social_links jsonb not null default '{}'::jsonb;

alter table public.profiles drop constraint if exists profiles_social_links_shape;
alter table public.profiles add constraint profiles_social_links_shape check (
  jsonb_typeof(social_links) = 'object'
  and pg_column_size(social_links) < 4000
  and (social_links - array['portfolio','instagram','facebook','linkedin','github','tiktok','youtube']) = '{}'::jsonb
);

grant update (social_links) on public.profiles to authenticated;

-- Contas existentes: "site" vira portfólio; github/linkedin já salvos são copiados.
update public.profiles set social_links = jsonb_strip_nulls(jsonb_build_object(
  'portfolio', nullif(website, ''),
  'github', nullif(github, ''),
  'linkedin', nullif(linkedin, '')
)) where social_links = '{}'::jsonb and (coalesce(website,'') <> '' or coalesce(github,'') <> '' or coalesce(linkedin,'') <> '');

create or replace function public.sync_public_profile_cards()
 returns trigger language plpgsql security definer set search_path to 'pg_catalog'
as $function$
begin
  insert into public.public_profiles (
    id, role, name, created_at, bio, location, avatar_url, banner_url,
    skills, education, rating, reviews, verified, social_links
  ) values (
    new.id, new.role, new.name, new.created_at, new.bio, new.location,
    new.avatar_url, new.banner_url, new.skills, new.education,
    new.rating, new.reviews, new.verified, new.social_links
  )
  on conflict (id) do update set
    role = excluded.role, name = excluded.name, created_at = excluded.created_at,
    bio = excluded.bio, location = excluded.location, avatar_url = excluded.avatar_url,
    banner_url = excluded.banner_url, skills = excluded.skills, education = excluded.education,
    rating = excluded.rating, reviews = excluded.reviews, verified = excluded.verified,
    social_links = excluded.social_links;
  return new;
end
$function$;

drop trigger if exists profiles_sync_public_profile_cards on public.profiles;
create trigger profiles_sync_public_profile_cards
after insert or update of role, name, created_at, bio, location, avatar_url, banner_url, skills, education, rating, reviews, verified, social_links
on public.profiles for each row execute function public.sync_public_profile_cards();

update public.public_profiles pp set social_links = p.social_links from public.profiles p where p.id = pp.id;
