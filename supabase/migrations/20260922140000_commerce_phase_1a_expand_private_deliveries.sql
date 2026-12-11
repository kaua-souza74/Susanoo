-- Commerce Phase 1A / Expand.
-- Backward-compatible with the current Production publisher: it only creates
-- the new private delivery bucket and its owner-scoped Storage policies.
-- No marketplace tables, grants, or existing bucket are changed here.

do $$
declare
  bucket_is_public boolean;
  bucket_limit bigint;
begin
  select public, file_size_limit
    into bucket_is_public, bucket_limit
  from storage.buckets
  where id = 'marketplace-deliveries';

  if found then
    if bucket_is_public then
      raise exception 'marketplace-deliveries exists as public; refusing unsafe reuse';
    end if;
    if bucket_limit is distinct from 104857600::bigint then
      raise exception 'marketplace-deliveries has an unexpected file size limit';
    end if;
  else
    insert into storage.buckets (id, name, public, file_size_limit)
    values ('marketplace-deliveries', 'marketplace-deliveries', false, 104857600);
  end if;
end;
$$;

drop policy if exists marketplace_deliveries_developer_read on storage.objects;
create policy marketplace_deliveries_developer_read
  on storage.objects for select to authenticated
  using (
    bucket_id = 'marketplace-deliveries'
    and owner_id = (select auth.uid())::text
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.role = 'developer'
    )
  );

drop policy if exists marketplace_deliveries_developer_insert on storage.objects;
create policy marketplace_deliveries_developer_insert
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'marketplace-deliveries'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.role = 'developer'
    )
  );

drop policy if exists marketplace_deliveries_developer_delete on storage.objects;
create policy marketplace_deliveries_developer_delete
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'marketplace-deliveries'
    and owner_id = (select auth.uid())::text
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.role = 'developer'
    )
  );
