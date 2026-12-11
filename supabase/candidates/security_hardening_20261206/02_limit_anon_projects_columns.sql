-- Limit anonymous reads on public.projects to the columns used by public
-- showcase queries. Authenticated members retain their existing table grant.
-- This does not change row-level policies or any project data.

BEGIN;
-- After verifying Dashboard ref dgbubqnzzttdkmlnifsa and database postgres,
-- add this line immediately below BEGIN:
-- SET LOCAL susanoo.compatibility.approved_database = 'postgres';
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

DO $target$
BEGIN
  IF current_user <> 'postgres'
     OR current_database() <> 'postgres'
     OR current_setting('susanoo.compatibility.approved_database', true) IS DISTINCT FROM 'postgres' THEN
    RAISE EXCEPTION 'Compatibility target: verify SUSANOO project and approve this database before applying';
  END IF;
END
$target$;

DO $preflight$
DECLARE
  v_missing_columns text[];
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relname = 'projects'
      AND c.relkind = 'r'
      AND c.relrowsecurity
  ) THEN
    RAISE EXCEPTION 'Expected public.projects table with RLS enabled';
  END IF;

  IF (
    SELECT count(*)
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'projects'
      AND cmd = 'SELECT'
      AND roles @> ARRAY['public']::name[]
  ) <> 1 OR NOT EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'projects'
      AND policyname = 'projects_select_policy'
      AND cmd = 'SELECT'
      AND roles @> ARRAY['public']::name[]
      AND qual LIKE '%show_in_gallery = true%'
      AND qual LIKE '%client_id = auth.uid()%'
      AND qual LIKE '%developer_id = auth.uid()%'
  ) THEN
    RAISE EXCEPTION 'Unexpected public.projects SELECT policy; review current RLS before applying';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM information_schema.table_privileges
    WHERE table_schema = 'public'
      AND table_name = 'projects'
      AND grantee = 'PUBLIC'
      AND privilege_type = 'SELECT'
  ) THEN
    RAISE EXCEPTION 'PUBLIC has a direct SELECT grant on projects; review before applying';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM information_schema.column_privileges
    WHERE table_schema = 'public'
      AND table_name = 'projects'
      AND grantee = 'PUBLIC'
      AND privilege_type = 'SELECT'
  ) THEN
    RAISE EXCEPTION 'PUBLIC has direct column-level SELECT grants on projects; review before applying';
  END IF;

  SELECT array_agg(expected.column_name ORDER BY expected.column_name)
  INTO v_missing_columns
  FROM unnest(ARRAY[
    'id', 'name', 'description', 'show_in_gallery', 'created_at',
    'cover_url', 'deploy_url', 'domain_url', 'product_type', 'video_url',
    'developer_id'
  ]::text[]) AS expected(column_name)
  WHERE NOT EXISTS (
    SELECT 1
    FROM information_schema.columns c
    WHERE c.table_schema = 'public'
      AND c.table_name = 'projects'
      AND c.column_name = expected.column_name
  );

  IF v_missing_columns IS NOT NULL THEN
    RAISE EXCEPTION 'Expected public showcase columns are missing: %', v_missing_columns;
  END IF;

  IF NOT has_table_privilege('authenticated', 'public.projects', 'SELECT') THEN
    RAISE EXCEPTION 'authenticated must retain its current table-level SELECT grant';
  END IF;
END
$preflight$;

REVOKE SELECT ON TABLE public.projects FROM anon;

-- Remove any older column-level SELECT grants before applying the allowlist.
DO $revoke_columns$
DECLARE
  v_column text;
BEGIN
  FOR v_column IN
    SELECT column_name
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'projects'
  LOOP
    EXECUTE format('REVOKE SELECT (%I) ON TABLE public.projects FROM anon', v_column);
  END LOOP;
END
$revoke_columns$;

GRANT SELECT (
  id,
  name,
  description,
  show_in_gallery,
  created_at,
  cover_url,
  deploy_url,
  domain_url,
  product_type,
  video_url,
  developer_id
) ON TABLE public.projects TO anon;

DO $postflight$
DECLARE
  v_allowed_columns text[] := ARRAY[
    'id', 'name', 'description', 'show_in_gallery', 'created_at',
    'cover_url', 'deploy_url', 'domain_url', 'product_type', 'video_url',
    'developer_id'
  ];
BEGIN
  IF has_table_privilege('anon', 'public.projects', 'SELECT') THEN
    RAISE EXCEPTION 'anon still has table-level SELECT on public.projects';
  END IF;

  IF NOT has_table_privilege('authenticated', 'public.projects', 'SELECT') THEN
    RAISE EXCEPTION 'authenticated lost its table-level SELECT grant';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM information_schema.columns c
    WHERE c.table_schema = 'public'
      AND c.table_name = 'projects'
      AND has_column_privilege('anon', 'public.projects', c.column_name, 'SELECT')
        IS DISTINCT FROM (c.column_name = ANY(v_allowed_columns))
  ) THEN
    RAISE EXCEPTION 'anon projects column grants do not match the approved allowlist';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relname = 'projects'
      AND c.relrowsecurity
  ) THEN
    RAISE EXCEPTION 'RLS was unexpectedly disabled on public.projects';
  END IF;
END
$postflight$;

COMMIT;
