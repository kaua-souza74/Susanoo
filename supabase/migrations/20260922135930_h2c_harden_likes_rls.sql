-- H2-C: isolate least-privilege hardening for public.likes.
-- Prepared for controlled manual SQL Editor application; NOT APPLIED.
--
-- Expected reviewed baseline (2026-10-06): owner postgres, RLS/FORCE RLS off,
-- no policies, no column ACLs, and broad anon/authenticated table grants.
-- The preflight below fails on unexpected owner, FORCE RLS, policy, or column
-- ACL drift. Broad table grants to PUBLIC/anon/authenticated are intentionally
-- removed because the reviewed baseline confirmed they are excessive.

begin;

do $h2c_preflight$
declare
  likes_oid oid;
  likes_owner name;
  rls_enabled boolean;
  force_rls boolean;
  policy_count integer;
  primary_key_count integer;
  unique_constraint_count integer;
  foreign_key_count integer;
  service_bypasses_rls boolean;
begin
  select c.oid, owner_role.rolname, c.relrowsecurity, c.relforcerowsecurity
    into likes_oid, likes_owner, rls_enabled, force_rls
  from pg_catalog.pg_class c
  join pg_catalog.pg_namespace n on n.oid = c.relnamespace
  join pg_catalog.pg_roles owner_role on owner_role.oid = c.relowner
  where n.nspname = 'public'
    and c.relname = 'likes'
    and c.relkind in ('r', 'p');

  if likes_oid is null then
    raise exception 'H2-C preflight failed: public.likes does not exist';
  end if;

  if likes_owner <> 'postgres' then
    raise exception 'H2-C preflight failed: public.likes owner is %, expected postgres', likes_owner;
  end if;

  if force_rls then
    raise exception 'H2-C preflight failed: FORCE ROW LEVEL SECURITY is unexpectedly enabled';
  end if;

  select count(*)::integer
    into policy_count
  from pg_catalog.pg_policy p
  where p.polrelid = likes_oid;

  if exists (
    select 1
    from pg_catalog.pg_policy p
    where p.polrelid = likes_oid
      and p.polname not in (
        'h2c_likes_select_own',
        'h2c_likes_insert_own',
        'h2c_likes_delete_own'
      )
  ) then
    raise exception 'H2-C preflight failed: public.likes has an unrecognized policy; review policy drift before proceeding';
  end if;

  if rls_enabled and policy_count <> 3 then
    raise exception 'H2-C preflight failed: RLS is on but the exact three H2-C policies are not present';
  end if;

  if not rls_enabled and policy_count not in (0, 3) then
    raise exception 'H2-C preflight failed: partial H2-C policy set found while RLS is off';
  end if;

  select
    count(*) filter (where con.contype = 'p')::integer,
    count(*) filter (where con.contype = 'u')::integer,
    count(*) filter (where con.contype = 'f')::integer
    into primary_key_count, unique_constraint_count, foreign_key_count
  from pg_catalog.pg_constraint con
  where con.conrelid = likes_oid;

  if primary_key_count <> 1 or unique_constraint_count <> 1 or foreign_key_count <> 2 then
    raise exception 'H2-C preflight failed: public.likes constraint inventory differs from reviewed PK/UNIQUE/two-FK baseline';
  end if;

  select rolbypassrls
    into service_bypasses_rls
  from pg_catalog.pg_roles
  where rolname = 'service_role';

  if service_bypasses_rls is distinct from true
     or not has_table_privilege('service_role', likes_oid, 'SELECT')
     or not has_table_privilege('service_role', likes_oid, 'INSERT')
     or not has_table_privilege('service_role', likes_oid, 'UPDATE')
     or not has_table_privilege('service_role', likes_oid, 'DELETE') then
    raise exception 'H2-C preflight failed: service_role lacks reviewed BYPASSRLS or table privileges';
  end if;

  -- The reviewed baseline had zero explicit column ACLs. On a re-run, permit
  -- only the four column grants this migration creates (SELECT/INSERT on the
  -- two columns used by the authenticated client). Any other column ACL stops.
  if exists (
    select 1
    from pg_catalog.pg_attribute a
    cross join lateral pg_catalog.aclexplode(a.attacl) acl
    where a.attrelid = likes_oid
      and a.attnum > 0
      and not a.attisdropped
      and a.attacl is not null
      and not (
        acl.grantee = (select oid from pg_catalog.pg_roles where rolname = 'authenticated')
        and a.attname in ('user_id', 'project_id')
        and acl.privilege_type in ('SELECT', 'INSERT')
      )
  ) then
    raise exception 'H2-C preflight failed: unexpected explicit column ACL on public.likes';
  end if;
end;
$h2c_preflight$;

alter table public.likes enable row level security;

-- Remove only these reviewed client-role grants. service_role and the owner
-- are deliberately excluded and retain their existing privileges.
revoke all privileges on table public.likes from public, anon, authenticated;
revoke all privileges (user_id, project_id)
  on table public.likes from public, anon, authenticated;

-- Re-execution replaces only the three policies owned by this migration.
-- The preflight rejects every other policy name before these drops run.
drop policy if exists h2c_likes_select_own on public.likes;
drop policy if exists h2c_likes_insert_own on public.likes;
drop policy if exists h2c_likes_delete_own on public.likes;

grant select (user_id, project_id) on table public.likes to authenticated;
grant insert (user_id, project_id) on table public.likes to authenticated;
grant delete on table public.likes to authenticated;

create policy h2c_likes_select_own
  on public.likes
  for select
  to authenticated
  using (user_id = (select auth.uid()));

create policy h2c_likes_insert_own
  on public.likes
  for insert
  to authenticated
  with check (user_id = (select auth.uid()));

create policy h2c_likes_delete_own
  on public.likes
  for delete
  to authenticated
  using (user_id = (select auth.uid()));

commit;
