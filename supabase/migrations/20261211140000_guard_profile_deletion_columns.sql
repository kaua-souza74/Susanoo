-- Os campos de exclusão de conta só podem ser escritos pelo servidor (service role).
-- Sem isso, a política profiles_update_own deixaria o próprio usuário antecipar a exclusão
-- (deletion_scheduled_for no passado) ou marcar deleted_at e travar o fluxo.
create or replace function public.guard_profile_deletion_columns()
 returns trigger language plpgsql set search_path to 'pg_catalog'
as $function$
begin
  if current_user in ('authenticated', 'anon') and (
       new.deletion_requested_at is distinct from old.deletion_requested_at
    or new.deletion_scheduled_for is distinct from old.deletion_scheduled_for
    or new.deleted_at is distinct from old.deleted_at
  ) then
    raise exception 'Campos de exclusão de conta são somente leitura' using errcode = '42501';
  end if;
  return new;
end
$function$;

revoke execute on function public.guard_profile_deletion_columns() from public, anon, authenticated;

drop trigger if exists profiles_guard_deletion_columns on public.profiles;
create trigger profiles_guard_deletion_columns
before update on public.profiles
for each row execute function public.guard_profile_deletion_columns();
