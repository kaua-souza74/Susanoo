-- Commerce Phase 1A / Contract + hardening.
-- Apply only after the new publisher is deployed and Migration A is present.
-- Preflight is intentionally fail-closed; this migration never rewrites data.

do $$
declare
  bucket_is_public boolean;
  bucket_limit bigint;
begin
  if to_regclass('public.marketplace_templates') is null
     or to_regclass('public.marketplace_purchases') is null
     or to_regclass('public.cart_items') is null then
    raise exception 'Commerce preflight failed: required marketplace tables are missing';
  end if;

  select public, file_size_limit
    into bucket_is_public, bucket_limit
  from storage.buckets
  where id = 'marketplace-deliveries';

  if not found or bucket_is_public is distinct from false
     or bucket_limit is distinct from 104857600::bigint then
    raise exception 'Commerce preflight failed: private delivery bucket is missing or misconfigured';
  end if;

  if not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'marketplace_templates'
      and column_name = 'status'
      and column_default ilike '%pending%'
  ) then
    raise exception 'Commerce preflight failed: marketplace_templates.status must default to pending';
  end if;

  if exists (
    select 1
    from public.marketplace_templates
    where delivery_type = 'zip'
      and (
        zip_url ilike '%/storage/v1/object/public/project_files/marketplace_zips/%'
        or zip_url ilike '%/object/public/project_files/marketplace_zips/%'
        or zip_url like 'marketplace_zips/%'
      )
  ) then
    raise exception 'Commerce preflight failed: templates still reference public legacy ZIP delivery';
  end if;

  if exists (
    select 1 from storage.objects
    where bucket_id = 'project_files'
      and name like 'marketplace_zips/%'
  ) then
    raise exception 'Commerce preflight failed: legacy marketplace ZIP objects need private migration or removal';
  end if;

  if exists (
    select 1 from public.cart_items
    where user_id is null or project_id is null
  ) then
    raise exception 'Commerce preflight failed: cart_items has null user_id or project_id';
  end if;
end;
$$;

alter table public.marketplace_templates enable row level security;
alter table public.marketplace_purchases enable row level security;
alter table public.cart_items enable row level security;

-- Remove pre-existing policies on these tables so permissive legacy policies
-- cannot OR together with the final owner-scoped policies below.
do $$
declare
  policy record;
begin
  for policy in
    select schemaname, tablename, policyname
    from pg_policies
    where schemaname = 'public'
      and tablename in ('marketplace_templates', 'marketplace_purchases', 'cart_items')
  loop
    execute format('drop policy %I on %I.%I', policy.policyname, policy.schemaname, policy.tablename);
  end loop;
end;
$$;

-- Public catalog reads are limited to non-delivery fields and approved rows.
revoke all privileges on table public.marketplace_templates from public, anon, authenticated;
revoke all privileges (
  id, dev_id, name, description, category, demo_url, delivery_type,
  github_url, zip_url, price, tags, cover_images, status, views, sales_count,
  created_at, updated_at
) on table public.marketplace_templates from public, anon, authenticated;
grant select (
  id, dev_id, name, description, category, demo_url, delivery_type,
  price, tags, cover_images, status, views, sales_count, created_at, updated_at
) on table public.marketplace_templates to anon, authenticated;
grant insert (
  dev_id, name, description, category, demo_url, delivery_type,
  github_url, zip_url, price, tags, cover_images
) on table public.marketplace_templates to authenticated;
grant update (
  name, description, category, demo_url, delivery_type,
  github_url, zip_url, price, tags, cover_images
) on table public.marketplace_templates to authenticated;

create policy marketplace_templates_public_read
  on public.marketplace_templates for select to anon
  using (status = 'approved');

create policy marketplace_templates_authenticated_read
  on public.marketplace_templates for select to authenticated
  using (
    status = 'approved'
    or (
      dev_id = (select auth.uid())
      and exists (
        select 1 from public.profiles p
        where p.id = (select auth.uid()) and p.role = 'developer'
      )
    )
  );

create policy marketplace_templates_developer_insert
  on public.marketplace_templates for insert to authenticated
  with check (
    dev_id = (select auth.uid())
    and status = 'pending'
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.role = 'developer'
    )
    and (delivery_type <> 'zip' or zip_url like ((select auth.uid())::text || '/%'))
  );

create policy marketplace_templates_developer_update
  on public.marketplace_templates for update to authenticated
  using (
    dev_id = (select auth.uid())
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.role = 'developer'
    )
  )
  with check (
    dev_id = (select auth.uid())
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.role = 'developer'
    )
    and (delivery_type <> 'zip' or zip_url like ((select auth.uid())::text || '/%'))
  );

-- Purchase records are readable by buyer/seller, but written only by trusted
-- backend payment processing.
revoke all privileges on table public.marketplace_purchases from public, anon, authenticated;
revoke all privileges (
  id, template_id, buyer_id, dev_id, price_paid, platform_fee,
  dev_revenue, status, chat_opened, created_at
) on table public.marketplace_purchases from public, anon, authenticated;
grant select on table public.marketplace_purchases to authenticated;

create policy marketplace_purchases_owner_read
  on public.marketplace_purchases for select to authenticated
  using (buyer_id = (select auth.uid()) or dev_id = (select auth.uid()));

-- Cart rows contain only owner-scoped references, never trusted pricing.
alter table public.cart_items alter column user_id set not null;
alter table public.cart_items alter column project_id set not null;
revoke all privileges on table public.cart_items from public, anon, authenticated;
revoke all privileges (id, user_id, project_id, created_at)
  on table public.cart_items from public, anon, authenticated;
grant select (id, user_id, project_id, created_at)
  on table public.cart_items to authenticated;
grant insert (user_id, project_id)
  on table public.cart_items to authenticated;
grant delete on table public.cart_items to authenticated;

create policy cart_items_owner_read
  on public.cart_items for select to authenticated
  using (user_id = (select auth.uid()));

create policy cart_items_owner_insert
  on public.cart_items for insert to authenticated
  with check (user_id = (select auth.uid()));

create policy cart_items_owner_delete
  on public.cart_items for delete to authenticated
  using (user_id = (select auth.uid()));
