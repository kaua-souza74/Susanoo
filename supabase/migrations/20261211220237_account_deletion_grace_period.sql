-- Exclusão de conta com 30 dias de carência.
-- deletion_requested_at: quando a pessoa pediu; deletion_scheduled_for: quando os dados pessoais serão apagados;
-- deleted_at: quando a anonimização foi feita. Só o servidor (service role) escreve nesses campos.
alter table public.profiles
  add column if not exists deletion_requested_at timestamptz,
  add column if not exists deletion_scheduled_for timestamptz,
  add column if not exists deleted_at timestamptz;

create index if not exists profiles_deletion_scheduled_idx
  on public.profiles (deletion_scheduled_for)
  where deletion_scheduled_for is not null and deleted_at is null;

-- Conta desativada/excluída some do perfil público.
create or replace function public.sync_public_profile_cards()
 returns trigger language plpgsql security definer set search_path to 'pg_catalog'
as $function$
begin
  if new.deletion_requested_at is not null then
    delete from public.public_profiles where id = new.id;
    return new;
  end if;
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
after insert or update of role, name, created_at, bio, location, avatar_url, banner_url, skills, education, rating, reviews, verified, social_links, deletion_requested_at
on public.profiles for each row execute function public.sync_public_profile_cards();
