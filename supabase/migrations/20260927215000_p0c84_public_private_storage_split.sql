-- P0-C8.4 local-only preparation. Do not apply outside an isolated staging project.
-- Keep legacy project_files readable for existing public URLs, but freeze all
-- new client writes there until an object-by-object migration plan is approved.

do $$
begin
  if not exists (select 1 from storage.buckets where id = 'susanoo_public_assets') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('susanoo_public_assets', 'susanoo_public_assets', true, 10485760,
      array['image/jpeg','image/png','image/webp','image/avif']::text[]);
  elsif exists (select 1 from storage.buckets where id = 'susanoo_public_assets'
      and (public is distinct from true or file_size_limit is distinct from 10485760::bigint
        or allowed_mime_types is distinct from array['image/jpeg','image/png','image/webp','image/avif']::text[])) then
    raise exception 'P0-C8.4 preflight failed: susanoo_public_assets bucket config mismatch';
  end if;
  if not exists (select 1 from storage.buckets where id = 'project_files_private') then
    insert into storage.buckets (id, name, public, file_size_limit)
    values ('project_files_private', 'project_files_private', false, 52428800);
  elsif exists (select 1 from storage.buckets where id = 'project_files_private'
      and (public is distinct from false or file_size_limit is distinct from 52428800::bigint)) then
    raise exception 'P0-C8.4 preflight failed: project_files_private bucket config mismatch';
  end if;
end $$;

drop policy if exists p0c84_public_assets_read on storage.objects;
create policy p0c84_public_assets_read on storage.objects for select to anon, authenticated
  using (bucket_id = 'susanoo_public_assets');
drop policy if exists p0c84_public_assets_owner_insert on storage.objects;
create policy p0c84_public_assets_owner_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'susanoo_public_assets' and
    (storage.foldername(name))[1] in ('avatars','banners','profiles','covers','marketplace_covers') and
    (storage.foldername(name))[2] = (select auth.uid())::text and
    coalesce((select auth.jwt())->>'is_anonymous','false') <> 'true');
drop policy if exists p0c84_public_assets_owner_update on storage.objects;
create policy p0c84_public_assets_owner_update on storage.objects for update to authenticated
  using (bucket_id = 'susanoo_public_assets' and
    (storage.foldername(name))[1] in ('avatars','banners','profiles','covers','marketplace_covers') and
    (storage.foldername(name))[2] = (select auth.uid())::text and
    coalesce((select auth.jwt())->>'is_anonymous','false') <> 'true')
  with check (bucket_id = 'susanoo_public_assets' and
    (storage.foldername(name))[1] in ('avatars','banners','profiles','covers','marketplace_covers') and
    (storage.foldername(name))[2] = (select auth.uid())::text and
    coalesce((select auth.jwt())->>'is_anonymous','false') <> 'true');
drop policy if exists p0c84_public_assets_owner_delete on storage.objects;
create policy p0c84_public_assets_owner_delete on storage.objects for delete to authenticated
  using (bucket_id = 'susanoo_public_assets' and
    (storage.foldername(name))[1] in ('avatars','banners','profiles','covers','marketplace_covers') and
    (storage.foldername(name))[2] = (select auth.uid())::text and
    coalesce((select auth.jwt())->>'is_anonymous','false') <> 'true');

drop policy if exists p0c84_private_project_files_select on storage.objects;
create policy p0c84_private_project_files_select on storage.objects for select to authenticated
  using (bucket_id = 'project_files_private' and
    (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and ((select public.is_susanoo_admin()) or exists (
      select 1 from public.projects p where p.id::text = (storage.foldername(storage.objects.name))[1]
        and p.developer_id = (select auth.uid())))
    and coalesce((select auth.jwt())->>'is_anonymous','false') <> 'true');
drop policy if exists p0c84_private_project_files_insert on storage.objects;
create policy p0c84_private_project_files_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'project_files_private' and
    (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and ((select public.is_susanoo_admin()) or exists (
      select 1 from public.projects p where p.id::text = (storage.foldername(storage.objects.name))[1]
        and p.developer_id = (select auth.uid())))
    and coalesce((select auth.jwt())->>'is_anonymous','false') <> 'true');
drop policy if exists p0c84_private_project_files_update on storage.objects;
create policy p0c84_private_project_files_update on storage.objects for update to authenticated
  using (bucket_id = 'project_files_private' and
    (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and ((select public.is_susanoo_admin()) or exists (
      select 1 from public.projects p where p.id::text = (storage.foldername(storage.objects.name))[1]
        and p.developer_id = (select auth.uid())))
    and coalesce((select auth.jwt())->>'is_anonymous','false') <> 'true')
  with check (bucket_id = 'project_files_private' and
    (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and ((select public.is_susanoo_admin()) or exists (
      select 1 from public.projects p where p.id::text = (storage.foldername(storage.objects.name))[1]
        and p.developer_id = (select auth.uid())))
    and coalesce((select auth.jwt())->>'is_anonymous','false') <> 'true');
drop policy if exists p0c84_private_project_files_delete on storage.objects;
create policy p0c84_private_project_files_delete on storage.objects for delete to authenticated
  using (bucket_id = 'project_files_private' and
    (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and ((select public.is_susanoo_admin()) or exists (
      select 1 from public.projects p where p.id::text = (storage.foldername(storage.objects.name))[1]
        and p.developer_id = (select auth.uid())))
    and coalesce((select auth.jwt())->>'is_anonymous','false') <> 'true');

-- Existing object bodies may already be served by the bucket's public flag.
-- Do not change it or move/delete objects here. Freeze all known legacy writes.
drop policy if exists "Public Delete Deploy" on storage.objects;
drop policy if exists "Public Display Deploy" on storage.objects;
drop policy if exists "Public Update Deploy" on storage.objects;
drop policy if exists "Public Upload Deploy" on storage.objects;
drop policy if exists p0c83_project_files_owner_insert on storage.objects;
drop policy if exists p0c83_project_files_owner_update on storage.objects;
drop policy if exists p0c83_project_files_owner_delete on storage.objects;
drop policy if exists p0c83_project_files_deploy_insert on storage.objects;
drop policy if exists p0c83_project_files_deploy_update on storage.objects;
drop policy if exists p0c83_project_files_deploy_delete on storage.objects;
do $$
declare p record;
begin
  for p in select policyname from pg_policies
    where schemaname='storage' and tablename='objects'
      and cmd in ('INSERT','UPDATE','DELETE','ALL')
      and (coalesce(qual,'') || ' ' || coalesce(with_check,'')) ilike '%project_files%'
      and (coalesce(qual,'') || ' ' || coalesce(with_check,'')) not ilike '%project_files_private%'
  loop
    execute format('drop policy %I on storage.objects', p.policyname);
  end loop;
end $$;

-- Bounded manual cleanup processor state. It can only see the existing allowlisted bucket.
do $$ begin
  if exists (select 1 from public.p0c83_attachment_orphan_cleanup where retry_count > 5) then
    raise exception 'P0-C8.4 preflight failed: cleanup queue has retry_count above the supported maximum';
  end if;
end $$;
alter table public.p0c83_attachment_orphan_cleanup
  add column if not exists state text not null default 'PENDING',
  add column if not exists last_error text,
  add column if not exists updated_at timestamptz not null default now();
alter table public.p0c83_attachment_orphan_cleanup
  drop constraint if exists p0c84_cleanup_state_check;
alter table public.p0c83_attachment_orphan_cleanup
  add constraint p0c84_cleanup_state_check check (state in ('PENDING','PROCESSING','DONE','FAILED'));
alter table public.p0c83_attachment_orphan_cleanup
  drop constraint if exists p0c84_cleanup_retry_check;
alter table public.p0c83_attachment_orphan_cleanup
  add constraint p0c84_cleanup_retry_check check (retry_count between 0 and 5);
create index if not exists p0c84_cleanup_pending_idx
  on public.p0c83_attachment_orphan_cleanup(created_at,id) where state='PENDING';

create schema if not exists p0c84_private;
revoke all on schema p0c84_private from public, anon, authenticated;
grant usage on schema p0c84_private to service_role;
grant usage on schema p0c84_private to authenticated;

create or replace function p0c84_private.can_read_marketplace_delivery(p_path text)
returns boolean
language sql stable security definer set search_path='' as $$
  select exists (
    select 1
    from public.marketplace_purchases mp
    join public.marketplace_templates mt on mt.id=mp.template_id
    where mp.buyer_id=(select auth.uid())
      and mp.dev_id=mt.dev_id
      and mp.status='completed'
      and mt.status='approved'
      and mt.delivery_type='zip'
      and mt.zip_url=p_path
      and (storage.foldername(p_path))[1]=mp.dev_id::text
  )
$$;
revoke all on function p0c84_private.can_read_marketplace_delivery(text) from public,anon,authenticated;
grant execute on function p0c84_private.can_read_marketplace_delivery(text) to authenticated;
drop policy if exists marketplace_deliveries_completed_buyer_read on storage.objects;
create policy marketplace_deliveries_completed_buyer_read on storage.objects for select to authenticated
  using (bucket_id='marketplace-deliveries' and p0c84_private.can_read_marketplace_delivery(name));

create or replace function p0c84_private.claim_attachment_cleanup(p_limit integer)
returns setof public.p0c83_attachment_orphan_cleanup
language plpgsql security definer set search_path='' as $$
begin
  if p_limit is null or p_limit < 1 or p_limit > 10 then raise exception 'INVALID_BATCH_SIZE'; end if;
  return query
    with picked as (
      select id from public.p0c83_attachment_orphan_cleanup
      where bucket='chat_attachments_v2' and retry_count < 5 and (
        state in ('PENDING','FAILED') or (state='PROCESSING' and updated_at < now()-interval '15 minutes')
      )
      order by created_at,id limit p_limit for update skip locked
    ), claimed as (
      update public.p0c83_attachment_orphan_cleanup q
      set state='PROCESSING', retry_count=q.retry_count+1, updated_at=now(), last_error=null
      from picked where q.id=picked.id returning q.*
    ) select * from claimed;
end $$;
revoke all on function p0c84_private.claim_attachment_cleanup(integer) from public,anon,authenticated;
grant execute on function p0c84_private.claim_attachment_cleanup(integer) to service_role;
create or replace function public.p0c84_claim_attachment_cleanup(p_limit integer)
returns setof public.p0c83_attachment_orphan_cleanup
language sql security invoker set search_path='' as $$
  select * from p0c84_private.claim_attachment_cleanup(p_limit)
$$;
revoke all on function public.p0c84_claim_attachment_cleanup(integer) from public,anon,authenticated;
grant execute on function public.p0c84_claim_attachment_cleanup(integer) to service_role;
