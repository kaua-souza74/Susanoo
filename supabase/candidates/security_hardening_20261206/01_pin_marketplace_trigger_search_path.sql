-- Pin the search_path for the marketplace_templates timestamp trigger.
-- This is a single-function hardening change; it does not modify table data.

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
  v_function oid := to_regprocedure('public.update_marketplace_updated_at()');
BEGIN
  IF v_function IS NULL THEN
    RAISE EXCEPTION 'Expected marketplace timestamp trigger function is missing';
  END IF;

  IF (SELECT prosecdef FROM pg_proc WHERE oid = v_function) IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'Unexpected SECURITY DEFINER state; stop and review the function';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_trigger
    WHERE tgfoid = v_function
      AND tgrelid = 'public.marketplace_templates'::regclass
      AND NOT tgisinternal
  ) THEN
    RAISE EXCEPTION 'Expected marketplace_templates trigger is not attached';
  END IF;
END
$preflight$;

ALTER FUNCTION public.update_marketplace_updated_at() SET search_path = '';

DO $postflight$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_proc p
    CROSS JOIN LATERAL unnest(coalesce(p.proconfig, ARRAY[]::text[])) AS u(setting)
    WHERE p.oid = to_regprocedure('public.update_marketplace_updated_at()')
      AND u.setting = 'search_path=""'
  ) THEN
    RAISE EXCEPTION 'Function search_path is not pinned to the empty path';
  END IF;
END
$postflight$;

COMMIT;
