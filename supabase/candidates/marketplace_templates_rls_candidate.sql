-- Candidate only. Do not place in the executable migrations directory until
-- the catalog preflight and disposable PostgreSQL suite have passed.
-- This transaction protects against partial privilege or policy changes.

begin;

do $preflight$
declare
  v_table_oid oid := to_regclass('public.marketplace_templates');
  v_owner name;
  v_status_attnum smallint;
  v_dev_attnum smallint;
  v_auth_id_attnum smallint;
  v_zip_guard text;
begin
  if v_table_oid is null then
    raise exception 'Marketplace RLS preflight: public.marketplace_templates is missing';
  end if;
  if to_regclass('public.marketplace_seller_authorizations') is not null then
    raise exception 'Marketplace RLS preflight: seller authorization table already exists; review drift';
  end if;

  select r.rolname
    into v_owner
  from pg_class c
  join pg_roles r on r.oid = c.relowner
  where c.oid = v_table_oid and c.relkind = 'r';

  if v_owner is null then
    raise exception 'Marketplace RLS preflight: marketplace_templates is not an ordinary table';
  end if;
  if current_user <> v_owner and not pg_has_role(current_user, v_owner, 'USAGE') then
    raise exception 'Marketplace RLS preflight: executor cannot administer marketplace_templates owner %', v_owner;
  end if;

  if exists (select 1 from pg_class where oid = v_table_oid and relrowsecurity) then
    raise exception 'Marketplace RLS preflight: RLS is already enabled; review drift before applying';
  end if;
  if exists (
    select 1 from pg_policy where polrelid = v_table_oid
  ) then
    raise exception 'Marketplace RLS preflight: unexpected existing policies; review before applying';
  end if;

  if to_regclass('auth.users') is null or to_regclass('public.profiles') is null then
    raise exception 'Marketplace RLS preflight: auth.users or public.profiles is missing';
  end if;
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'profiles'
      and column_name = 'role'
  ) then
    raise exception 'Marketplace RLS preflight: profiles.role is missing';
  end if;
  if not has_column_privilege('authenticated', 'public.profiles', 'id', 'SELECT')
     or not has_column_privilege('authenticated', 'public.profiles', 'role', 'SELECT')
     or has_column_privilege('authenticated', 'public.profiles', 'role', 'UPDATE') then
    raise exception 'Marketplace RLS preflight: authenticated profile-role read/immutability contract differs';
  end if;

  select attnum into v_status_attnum
  from pg_attribute
  where attrelid = v_table_oid and attname = 'status' and attnum > 0 and not attisdropped;
  select attnum into v_dev_attnum
  from pg_attribute
  where attrelid = v_table_oid and attname = 'dev_id' and attnum > 0 and not attisdropped;
  select attnum into v_auth_id_attnum
  from pg_attribute
  where attrelid = 'auth.users'::regclass and attname = 'id' and attnum > 0 and not attisdropped;

  if v_status_attnum is null or v_dev_attnum is null or v_auth_id_attnum is null then
    raise exception 'Marketplace RLS preflight: required status/dev_id/auth.users.id columns are missing';
  end if;

  if not exists (
    select 1 from pg_attrdef d
    where d.adrelid = v_table_oid
      and d.adnum = v_status_attnum
      and pg_get_expr(d.adbin, d.adrelid) ilike '%pending%'
  ) then
    raise exception 'Marketplace RLS preflight: status must default to pending';
  end if;

  if not exists (
    select 1
    from pg_constraint fk
    where fk.conrelid = v_table_oid
      and fk.contype = 'f'
      and fk.convalidated
      and fk.confrelid = 'auth.users'::regclass
      and fk.conkey = array[v_dev_attnum]::smallint[]
      and fk.confkey = array[v_auth_id_attnum]::smallint[]
  ) then
    raise exception 'Marketplace RLS preflight: validated dev_id -> auth.users(id) foreign key is missing';
  end if;

  select pg_get_constraintdef(oid, true) into v_zip_guard
  from pg_constraint
  where conrelid = v_table_oid
    and conname = 'p0c11_no_legacy_marketplace_zip'
    and contype = 'c'
    and not convalidated;
  if v_zip_guard is distinct from
    'CHECK (delivery_type <> ''zip''::text OR zip_url IS NULL OR zip_url !~* ''(^|/)marketplace_zips/''::text AND zip_url !~* ''/storage/v1/object/public/project_files/''::text AND zip_url !~* ''/object/public/project_files/''::text) NOT VALID' then
    raise exception 'Marketplace RLS preflight: expected unvalidated legacy ZIP guard is missing or changed';
  end if;

  if not exists (select 1 from pg_roles where rolname = 'anon')
     or not exists (select 1 from pg_roles where rolname = 'authenticated')
     or not exists (select 1 from pg_roles where rolname = 'service_role') then
    raise exception 'Marketplace RLS preflight: required Supabase roles are missing';
  end if;
end;
$preflight$;

create table public.marketplace_seller_authorizations (
  user_id uuid primary key references auth.users(id) on delete cascade,
  active boolean not null default true,
  granted_by uuid not null references auth.users(id) on delete restrict,
  granted_at timestamp with time zone not null default now(),
  updated_by uuid not null references auth.users(id) on delete restrict,
  updated_at timestamp with time zone not null default now()
);
alter table public.marketplace_seller_authorizations owner to postgres;
alter table public.marketplace_seller_authorizations enable row level security;
revoke all privileges on table public.marketplace_seller_authorizations from public, anon, authenticated;
grant select on table public.marketplace_seller_authorizations to service_role;
grant insert (user_id, active, granted_by, granted_at, updated_by, updated_at)
  on table public.marketplace_seller_authorizations to service_role;
grant update (active, granted_by, granted_at, updated_by, updated_at)
  on table public.marketplace_seller_authorizations to service_role;

create function public.is_marketplace_seller_authorized()
returns boolean
language sql
stable
security definer
set search_path = ''
as $seller_auth$
  select exists (
    select 1
    from public.marketplace_seller_authorizations seller_grant
    where seller_grant.user_id = (select auth.uid())
      and seller_grant.active
  );
$seller_auth$;
alter function public.is_marketplace_seller_authorized() owner to postgres;
revoke all privileges on function public.is_marketplace_seller_authorized() from public, anon, authenticated;
grant execute on function public.is_marketplace_seller_authorized() to authenticated;

alter table public.marketplace_templates enable row level security;

-- Remove both table-level and column-level access. Column ACLs are separate
-- PostgreSQL grants and must be revoked explicitly before granting the allowlist.
revoke all privileges on table public.marketplace_templates from public, anon, authenticated;

do $revoke_columns$
declare
  v_column record;
  v_privilege text;
begin
  for v_column in
    select attname
    from pg_attribute
    where attrelid = 'public.marketplace_templates'::regclass
      and attnum > 0 and not attisdropped
  loop
    foreach v_privilege in array array['SELECT', 'INSERT', 'UPDATE', 'REFERENCES'] loop
      execute format(
        'revoke %s (%I) on table public.marketplace_templates from public, anon, authenticated',
        v_privilege, v_column.attname
      );
    end loop;
  end loop;
end;
$revoke_columns$;

-- Public catalog consumers receive only fields read by the current catalog UI.
-- github_url and zip_url remain private delivery data.
grant select (
  id, dev_id, name, description, category, demo_url, delivery_type,
  price, tags, cover_images, status, created_at, updated_at
) on table public.marketplace_templates to anon, authenticated;

-- The current submit form inserts these columns and deliberately omits status,
-- which must remain the database default 'pending'.
grant insert (
  dev_id, name, description, category, demo_url, delivery_type,
  github_url, zip_url, price, tags, cover_images
) on table public.marketplace_templates to authenticated;

-- The authenticated server API uses the service role for its admin queue and
-- conditional status update. No client role receives UPDATE or DELETE.
grant select (
  id, dev_id, name, description, category, demo_url, delivery_type, price,
  created_at, status
) on table public.marketplace_templates to service_role;
grant update (status) on table public.marketplace_templates to service_role;

create policy marketplace_templates_anon_approved_read
  on public.marketplace_templates for select to anon
  using (status = 'approved');

create policy marketplace_templates_authenticated_catalog_and_owner_read
  on public.marketplace_templates for select to authenticated
  using (
    status = 'approved'
    or (
      dev_id = (select auth.uid())
      and (select public.is_marketplace_seller_authorized())
      and exists (
        select 1 from public.profiles p
        where p.id = (select auth.uid()) and p.role = 'developer'
      )
    )
  );

create policy marketplace_templates_developer_pending_insert
  on public.marketplace_templates for insert to authenticated
  with check (
    dev_id = (select auth.uid())
    and status = 'pending'
    and (select public.is_marketplace_seller_authorized())
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.role = 'developer'
    )
    and (
      delivery_type <> 'zip'
      or zip_url like ((select auth.uid())::text || '/%')
    )
  );

do $postflight$
declare
  v_column record;
  v_select_allowed boolean;
  v_insert_allowed boolean;
begin
  if has_table_privilege('anon', 'public.marketplace_templates', 'TRUNCATE')
     or has_table_privilege('anon', 'public.marketplace_templates', 'TRIGGER')
     or has_table_privilege('anon', 'public.marketplace_templates', 'REFERENCES')
     or has_table_privilege('authenticated', 'public.marketplace_templates', 'TRUNCATE')
     or has_table_privilege('authenticated', 'public.marketplace_templates', 'TRIGGER')
     or has_table_privilege('authenticated', 'public.marketplace_templates', 'REFERENCES') then
    raise exception 'Marketplace RLS postflight: anon/authenticated retain TRUNCATE or TRIGGER';
  end if;

  if has_table_privilege('anon', 'public.marketplace_templates', 'INSERT')
     or has_table_privilege('anon', 'public.marketplace_templates', 'SELECT')
     or has_table_privilege('anon', 'public.marketplace_templates', 'UPDATE')
     or has_table_privilege('anon', 'public.marketplace_templates', 'DELETE')
     or has_table_privilege('authenticated', 'public.marketplace_templates', 'SELECT')
     or has_table_privilege('authenticated', 'public.marketplace_templates', 'INSERT')
     or has_table_privilege('authenticated', 'public.marketplace_templates', 'UPDATE')
     or has_table_privilege('authenticated', 'public.marketplace_templates', 'DELETE') then
    raise exception 'Marketplace RLS postflight: unexpected table-level DML remains';
  end if;

  if not has_column_privilege('anon', 'public.marketplace_templates', 'name', 'SELECT')
     or has_column_privilege('anon', 'public.marketplace_templates', 'zip_url', 'SELECT')
     or has_column_privilege('anon', 'public.marketplace_templates', 'github_url', 'SELECT') then
    raise exception 'Marketplace RLS postflight: catalog SELECT allowlist is incorrect';
  end if;
  if not has_column_privilege('authenticated', 'public.marketplace_templates', 'name', 'SELECT')
     or not has_column_privilege('authenticated', 'public.marketplace_templates', 'zip_url', 'INSERT')
     or has_column_privilege('authenticated', 'public.marketplace_templates', 'status', 'INSERT')
     or has_column_privilege('authenticated', 'public.marketplace_templates', 'status', 'UPDATE')
     or has_column_privilege('authenticated', 'public.marketplace_templates', 'dev_id', 'UPDATE') then
    raise exception 'Marketplace RLS postflight: authenticated column allowlist is incorrect';
  end if;

  for v_column in
    select attname
    from pg_attribute
    where attrelid = 'public.marketplace_templates'::regclass
      and attnum > 0 and not attisdropped
  loop
    v_select_allowed := v_column.attname = any(array[
      'id','dev_id','name','description','category','demo_url','delivery_type',
      'price','tags','cover_images','status','created_at','updated_at'
    ]);
    if has_column_privilege('anon', 'public.marketplace_templates', v_column.attname, 'SELECT') <> v_select_allowed then
      raise exception 'Marketplace RLS postflight: anon SELECT differs for column %', v_column.attname;
    end if;
    if has_column_privilege('authenticated', 'public.marketplace_templates', v_column.attname, 'SELECT') <> v_select_allowed then
      raise exception 'Marketplace RLS postflight: authenticated SELECT differs for column %', v_column.attname;
    end if;

    v_insert_allowed := v_column.attname = any(array[
      'dev_id','name','description','category','demo_url','delivery_type',
      'github_url','zip_url','price','tags','cover_images'
    ]);
    if has_column_privilege('anon', 'public.marketplace_templates', v_column.attname, 'INSERT') then
      raise exception 'Marketplace RLS postflight: anon can INSERT column %', v_column.attname;
    end if;
    if has_column_privilege('authenticated', 'public.marketplace_templates', v_column.attname, 'INSERT') <> v_insert_allowed then
      raise exception 'Marketplace RLS postflight: authenticated INSERT differs for column %', v_column.attname;
    end if;
    if has_column_privilege('anon', 'public.marketplace_templates', v_column.attname, 'UPDATE')
       or has_column_privilege('authenticated', 'public.marketplace_templates', v_column.attname, 'UPDATE') then
      raise exception 'Marketplace RLS postflight: anon/authenticated can UPDATE column %', v_column.attname;
    end if;
  end loop;

  if not has_column_privilege('service_role', 'public.marketplace_templates', 'status', 'UPDATE')
     or not has_column_privilege('service_role', 'public.marketplace_templates', 'id', 'SELECT') then
    raise exception 'Marketplace RLS postflight: service_role lacks the admin API privileges';
  end if;

  if not has_table_privilege('service_role', 'public.marketplace_seller_authorizations', 'SELECT')
     or not has_column_privilege('service_role', 'public.marketplace_seller_authorizations', 'user_id', 'INSERT')
     or not has_column_privilege('service_role', 'public.marketplace_seller_authorizations', 'active', 'UPDATE')
     or has_table_privilege('authenticated', 'public.marketplace_seller_authorizations', 'SELECT')
     or has_table_privilege('authenticated', 'public.marketplace_seller_authorizations', 'INSERT')
     or has_table_privilege('authenticated', 'public.marketplace_seller_authorizations', 'UPDATE')
     or has_table_privilege('authenticated', 'public.marketplace_seller_authorizations', 'DELETE')
     or has_function_privilege('anon', 'public.is_marketplace_seller_authorized()', 'EXECUTE')
     or not has_function_privilege('authenticated', 'public.is_marketplace_seller_authorized()', 'EXECUTE') then
    raise exception 'Marketplace RLS postflight: trusted seller authorization ACL differs';
  end if;
end;
$postflight$;

commit;
