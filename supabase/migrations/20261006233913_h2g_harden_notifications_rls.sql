-- H2-G: isolate least-privilege hardening for public.notifications.
-- Prepared only; do not apply until admin notification operations have moved
-- to a trusted server-side/service-role path and staging passes.
-- Expected baseline: owner postgres, RLS/FORCE RLS off, no policies or
-- explicit column ACLs, exact two reviewed constraints, and zero rows.

begin;

do $h2g_preflight$
declare
  notifications_oid oid;
  notifications_owner name;
  rls_enabled boolean;
  force_rls boolean;
  policy_count integer;
  column_acl_count integer;
  constraint_count integer;
  expected_pk_count integer;
  expected_fk_count integer;
  column_count integer;
  total_rows bigint;
  broadcast_rows bigint;
  personal_rows bigint;
  orphan_user_rows bigint;
  null_read_rows bigint;
  service_bypasses_rls boolean;
  service_role_oid oid;
begin
  select c.oid, owner_role.rolname, c.relrowsecurity, c.relforcerowsecurity
    into notifications_oid, notifications_owner, rls_enabled, force_rls
  from pg_catalog.pg_class c
  join pg_catalog.pg_namespace n on n.oid = c.relnamespace
  join pg_catalog.pg_roles owner_role on owner_role.oid = c.relowner
  where n.nspname = 'public'
    and c.relname = 'notifications'
    and c.relkind in ('r', 'p');

  if notifications_oid is null then
    raise exception 'H2-G preflight failed: public.notifications does not exist';
  end if;

  if notifications_owner <> 'postgres' then
    raise exception 'H2-G preflight failed: public.notifications owner is %, expected postgres', notifications_owner;
  end if;

  if rls_enabled then
    raise exception 'H2-G preflight failed: RLS is already enabled; expected the reviewed RLS-off baseline';
  end if;

  if force_rls then
    raise exception 'H2-G preflight failed: FORCE ROW LEVEL SECURITY is unexpectedly enabled';
  end if;

  select count(*)::integer
    into policy_count
  from pg_catalog.pg_policy p
  where p.polrelid = notifications_oid;

  if policy_count <> 0 then
    raise exception 'H2-G preflight failed: public.notifications has existing policies; review policy drift';
  end if;

  select count(*)::integer
    into column_acl_count
  from pg_catalog.pg_attribute a
  cross join lateral pg_catalog.aclexplode(a.attacl) acl
  where a.attrelid = notifications_oid
    and a.attnum > 0
    and not a.attisdropped
    and a.attacl is not null;

  if column_acl_count <> 0 then
    raise exception 'H2-G preflight failed: explicit column ACLs exist; review column grant drift';
  end if;

  select
    count(*)::integer,
    count(*) filter (
      where con.contype = 'p'
        and con.conname = 'notifications_pkey'
        and pg_catalog.pg_get_constraintdef(con.oid) = 'PRIMARY KEY (id)'
    )::integer,
    count(*) filter (
      where con.contype = 'f'
        and con.conname = 'notifications_user_id_fkey'
        and pg_catalog.pg_get_constraintdef(con.oid) =
          'FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE'
    )::integer
    into constraint_count, expected_pk_count, expected_fk_count
  from pg_catalog.pg_constraint con
  where con.conrelid = notifications_oid;

  if constraint_count <> 2 or expected_pk_count <> 1 or expected_fk_count <> 1 then
    raise exception 'H2-G preflight failed: notifications constraints differ from reviewed PK(id) and user_id FK baseline';
  end if;

  select count(*)::integer
    into column_count
  from pg_catalog.pg_attribute a
  where a.attrelid = notifications_oid
    and a.attnum > 0
    and not a.attisdropped;

  if column_count <> 7
     or not exists (select 1 from pg_catalog.pg_attribute where attrelid = notifications_oid and attname = 'id' and format_type(atttypid, atttypmod) = 'uuid' and attnotnull)
     or not exists (select 1 from pg_catalog.pg_attribute where attrelid = notifications_oid and attname = 'title' and format_type(atttypid, atttypmod) = 'text' and attnotnull)
     or not exists (select 1 from pg_catalog.pg_attribute where attrelid = notifications_oid and attname = 'content' and format_type(atttypid, atttypmod) = 'text' and attnotnull)
     or not exists (select 1 from pg_catalog.pg_attribute where attrelid = notifications_oid and attname = 'type' and format_type(atttypid, atttypmod) = 'text')
     or not exists (select 1 from pg_catalog.pg_attribute where attrelid = notifications_oid and attname = 'read' and format_type(atttypid, atttypmod) = 'boolean')
     or not exists (select 1 from pg_catalog.pg_attribute where attrelid = notifications_oid and attname = 'user_id' and format_type(atttypid, atttypmod) = 'uuid')
     or not exists (select 1 from pg_catalog.pg_attribute where attrelid = notifications_oid and attname = 'created_at' and format_type(atttypid, atttypmod) = 'timestamp with time zone') then
    raise exception 'H2-G preflight failed: public.notifications column inventory differs from the reviewed seven-column baseline';
  end if;

  select
    count(*)::bigint,
    count(*) filter (where user_id is null)::bigint,
    count(*) filter (where user_id is not null)::bigint,
    count(*) filter (where user_id is not null and u.id is null)::bigint,
    count(*) filter (where read is null)::bigint
    into total_rows, broadcast_rows, personal_rows, orphan_user_rows, null_read_rows
  from public.notifications n
  left join auth.users u on u.id = n.user_id;

  if total_rows <> 0
     or broadcast_rows <> 0
     or personal_rows <> 0
     or orphan_user_rows <> 0
     or null_read_rows <> 0 then
    raise exception 'H2-G preflight failed: notifications contains rows; review legacy data before applying this empty-table migration';
  end if;

  select oid, rolbypassrls
    into service_role_oid, service_bypasses_rls
  from pg_catalog.pg_roles
  where rolname = 'service_role';

  if service_bypasses_rls is distinct from true
     or service_role_oid is null
     or not has_table_privilege('service_role', notifications_oid, 'SELECT')
     or not has_table_privilege('service_role', notifications_oid, 'INSERT')
     or not has_table_privilege('service_role', notifications_oid, 'UPDATE')
     or not has_table_privilege('service_role', notifications_oid, 'DELETE') then
    raise exception 'H2-G preflight failed: service_role lacks reviewed BYPASSRLS or table privileges';
  end if;

  -- PUBLIC privileges are revoked below. Require service_role to hold these
  -- four privileges directly so its access cannot depend on PUBLIC grants.
  if exists (
    select 1
    from (values ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE')) expected(privilege_type)
    where not exists (
      select 1
      from pg_catalog.pg_class c
      cross join lateral pg_catalog.aclexplode(c.relacl) acl
      where c.oid = notifications_oid
        and acl.grantee = service_role_oid
        and acl.privilege_type = expected.privilege_type
    )
  ) then
    raise exception 'H2-G preflight failed: service_role CRUD privileges must be explicit, not inherited from PUBLIC';
  end if;
end;
$h2g_preflight$;

alter table public.notifications enable row level security;

-- Revoke only public/client table privileges. service_role and owner are untouched.
revoke all privileges on table public.notifications from public, anon, authenticated;

-- DashboardHeaderActions currently selects the full seven-column row. Keep the
-- grant column-scoped; authenticated clients can update only the shared read flag.
grant select (id, title, content, type, read, user_id, created_at)
  on table public.notifications to authenticated;
grant update (read) on table public.notifications to authenticated;

create policy h2g_notifications_select_visible
  on public.notifications
  for select
  to authenticated
  using (user_id = (select auth.uid()) or user_id is null);

create policy h2g_notifications_update_own
  on public.notifications
  for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

commit;
