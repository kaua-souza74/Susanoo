-- Phase 2: atomically replace the old SECURITY DEFINER view with the RLS table.
-- Apply this whole file only after 01_public_profiles_prepare.sql succeeds.

BEGIN;
-- After independently confirming Dashboard ref dgbubqnzzttdkmlnifsa and database
-- postgres, add this line immediately below BEGIN:
-- SET LOCAL susanoo.compatibility.approved_database = 'postgres';
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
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
  v_view_kind "char";
  v_table_kind "char";
BEGIN
  SELECT relkind INTO v_view_kind
  FROM pg_class WHERE oid = to_regclass('public.public_profiles');
  SELECT relkind INTO v_table_kind
  FROM pg_class WHERE oid = to_regclass('public.public_profile_cards');

  IF v_view_kind IS DISTINCT FROM 'v' OR v_table_kind IS DISTINCT FROM 'r' THEN
    RAISE EXCEPTION 'Expected old public_profiles view and prepared public_profile_cards table';
  END IF;

  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.public_profile_cards'::regclass) THEN
    RAISE EXCEPTION 'RLS is not enabled on public_profile_cards';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'chats'
      AND policyname = 'functional_chats_insert'
      AND with_check ILIKE '%public_profile_cards%'
  ) THEN
    RAISE EXCEPTION 'Chat policy still depends on the old public_profiles view';
  END IF;
END
$preflight$;

LOCK TABLE public.public_profile_cards IN ACCESS EXCLUSIVE MODE;

-- RESTRICT is intentional: any unexpected database dependency stops the swap.
DROP VIEW public.public_profiles;
ALTER TABLE public.public_profile_cards RENAME TO public_profiles;
ALTER TABLE public.public_profiles
  RENAME CONSTRAINT public_profile_cards_pkey TO public_profiles_pkey;
ALTER TABLE public.public_profiles
  RENAME CONSTRAINT public_profile_cards_profiles_fk TO public_profiles_profiles_fk;
ALTER POLICY public_profile_cards_public_read
  ON public.public_profiles
  RENAME TO public_profiles_public_read;

-- The trigger remains attached by table OID; point its function at the renamed table.
CREATE OR REPLACE FUNCTION public.sync_public_profile_cards()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $sync$
BEGIN
  INSERT INTO public.public_profiles (
    id, role, name, created_at, bio, location, avatar_url, banner_url,
    skills, education, rating, reviews, verified
  )
  VALUES (
    NEW.id, NEW.role, NEW.name, NEW.created_at, NEW.bio, NEW.location,
    NEW.avatar_url, NEW.banner_url, NEW.skills, NEW.education,
    NEW.rating, NEW.reviews, NEW.verified
  )
  ON CONFLICT (id) DO UPDATE SET
    role = EXCLUDED.role,
    name = EXCLUDED.name,
    created_at = EXCLUDED.created_at,
    bio = EXCLUDED.bio,
    location = EXCLUDED.location,
    avatar_url = EXCLUDED.avatar_url,
    banner_url = EXCLUDED.banner_url,
    skills = EXCLUDED.skills,
    education = EXCLUDED.education,
    rating = EXCLUDED.rating,
    reviews = EXCLUDED.reviews,
    verified = EXCLUDED.verified;
  RETURN NEW;
END
$sync$;

DO $postflight$
BEGIN
  IF (SELECT relkind FROM pg_class WHERE oid = 'public.public_profiles'::regclass) <> 'r'
     OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.public_profiles'::regclass) THEN
    RAISE EXCEPTION 'public_profiles is not a regular table with RLS enabled';
  END IF;

  IF to_regclass('public.public_profile_cards') IS NOT NULL THEN
    RAISE EXCEPTION 'Temporary projection table name remains after the swap';
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'public_profiles'
      AND cmd <> 'SELECT'
  ) THEN
    RAISE EXCEPTION 'Unexpected write policy exists on public_profiles';
  END IF;

  IF has_table_privilege('anon', 'public.public_profiles', 'INSERT')
     OR has_table_privilege('anon', 'public.public_profiles', 'UPDATE')
     OR has_table_privilege('anon', 'public.public_profiles', 'DELETE')
     OR has_table_privilege('authenticated', 'public.public_profiles', 'INSERT')
     OR has_table_privilege('authenticated', 'public.public_profiles', 'UPDATE')
     OR has_table_privilege('authenticated', 'public.public_profiles', 'DELETE') THEN
    RAISE EXCEPTION 'Browser roles have a write grant on public_profiles';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'public_profiles'
      AND policyname = 'public_profiles_public_read'
      AND cmd = 'SELECT'
  ) THEN
    RAISE EXCEPTION 'Expected public read policy is missing from public_profiles';
  END IF;
END
$postflight$;

NOTIFY pgrst, 'reload schema';

COMMIT;
