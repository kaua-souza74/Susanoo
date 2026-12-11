-- REVIEW CANDIDATE — do not run until the purchase/download API is ready.
--
-- Purpose:
--   1. Keep marketplace-deliveries private.
--   2. Let an authenticated buyer read only the ZIP attached to their own
--      completed marketplace_purchases row.
--   3. Preserve the existing seller, chat-attachment, and project-file fences.
--   4. Enforce cart row identifiers that already have no NULL values.
--
-- This script does not create purchases, process payment, expose zip_url, or
-- mint download links. The server must create marketplace_purchases with
-- status='completed' only after confirmed payment and must issue a short-lived
-- signed download URL only after checking the authenticated buyer.

begin;

do $preflight$
declare
  v_is_public boolean;
  v_size_limit bigint;
  v_permissive text;
  v_command text;
  v_qual text;
begin
  if to_regclass('public.marketplace_templates') is null
     or to_regclass('public.marketplace_purchases') is null
     or to_regclass('public.cart_items') is null
     or to_regclass('storage.objects') is null then
    raise exception 'Preflight failed: required marketplace or Storage tables are missing';
  end if;

  if to_regprocedure('public.is_susanoo_admin()') is null
     or to_regprocedure('public.is_marketplace_seller_authorized()') is null then
    raise exception 'Preflight failed: current admin/seller authorization helpers are missing';
  end if;

  select public, file_size_limit
    into v_is_public, v_size_limit
  from storage.buckets
  where id = 'marketplace-deliveries';

  if not found or v_is_public is distinct from false
     or v_size_limit is distinct from 104857600::bigint then
    raise exception 'Preflight failed: marketplace-deliveries is not the expected private 100 MiB bucket';
  end if;

  if exists (
    select 1 from public.cart_items
    where user_id is null or project_id is null
  ) then
    raise exception 'Preflight failed: cart_items still contains NULL user_id/project_id rows';
  end if;

  if exists (
    select 1
    from public.marketplace_templates mt
    where mt.status = 'approved'
      and mt.delivery_type = 'zip'
      and (
        mt.zip_url is null
        or not exists (
          select 1 from storage.objects o
          where o.bucket_id = 'marketplace-deliveries'
            and o.name = mt.zip_url
        )
      )
  ) then
    raise exception 'Preflight failed: an approved ZIP template has no matching private delivery object';
  end if;

  select permissive, cmd, qual
    into v_permissive, v_command, v_qual
  from pg_policies
  where schemaname = 'storage'
    and tablename = 'objects'
    and policyname = 'functional_private_storage_read_fence';

  if not found or v_permissive <> 'RESTRICTIVE' or v_command <> 'SELECT'
     or coalesce(v_qual, '') not ilike '%chat_attachments_v2%'
     or coalesce(v_qual, '') not ilike '%marketplace-deliveries%'
     or coalesce(v_qual, '') not ilike '%project_files_private%'
     or coalesce(v_qual, '') not ilike '%is_marketplace_seller_authorized%' then
    raise exception 'Preflight failed: the expected private-storage read fence was not found; review current Storage policies before applying';
  end if;
end;
$preflight$;

-- These rows are already non-NULL in the current database. Keep the same
-- invariant at the table level, including for trusted server-side writes.
alter table public.cart_items
  alter column user_id set not null,
  alter column project_id set not null;

create schema if not exists p0c84_private;
revoke all on schema p0c84_private from public, anon, authenticated;
grant usage on schema p0c84_private to authenticated, service_role;

-- The purchase row is the entitlement. Matching the exact current ZIP path
-- prevents a buyer from using a purchase for a different seller/object. A
-- completed buyer keeps access if the listing is later unpublished; disputed
-- or pending rows do not grant access.
create or replace function p0c84_private.can_read_marketplace_delivery(p_path text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_path is not null and exists (
    select 1
    from public.marketplace_purchases mp
    join public.marketplace_templates mt on mt.id = mp.template_id
    where mp.buyer_id = (select auth.uid())
      and mp.dev_id = mt.dev_id
      and mp.status = 'completed'
      and mt.delivery_type = 'zip'
      and mt.zip_url = p_path
      and (storage.foldername(p_path))[1] = mp.dev_id::text
  )
$$;

revoke all on function p0c84_private.can_read_marketplace_delivery(text)
  from public, anon, authenticated;
grant execute on function p0c84_private.can_read_marketplace_delivery(text)
  to authenticated;

-- A permissive buyer policy is required in addition to the existing seller
-- policies. It is still intersected with the restrictive fence below.
drop policy if exists marketplace_deliveries_completed_buyer_read
  on storage.objects;
create policy marketplace_deliveries_completed_buyer_read
  on storage.objects for select to authenticated
  using (
    bucket_id = 'marketplace-deliveries'
    and p0c84_private.can_read_marketplace_delivery(name)
  );

-- The existing restrictive policy allowed only the seller for this bucket.
-- Extend that single branch to include completed buyers while retaining the
-- chat and project-file restrictions that were already in force.
drop policy functional_private_storage_read_fence on storage.objects;
create policy functional_private_storage_read_fence
  on storage.objects as restrictive for select to authenticated
  using (
    case
      when bucket_id = 'chat_attachments_v2' then false
      when bucket_id = 'marketplace-deliveries' then (
        (
          (storage.foldername(name))[1] = (select auth.uid())::text
          and (select public.is_marketplace_seller_authorized())
        )
        or p0c84_private.can_read_marketplace_delivery(name)
      )
      when bucket_id = 'project_files_private' then (
        (select public.is_susanoo_admin())
        or exists (
          select 1
          from public.projects p
          where p.id::text = (storage.foldername(objects.name))[1]
            and (
              p.client_id = (select auth.uid())
              or p.developer_id = (select auth.uid())
            )
        )
      )
      else true
    end
  );

commit;
