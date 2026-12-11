-- Phase 1: create and backfill a sanitized RLS table beside the existing view.
-- Apply this whole file once. It briefly locks profile writes while the projection
-- is backfilled and the chat insert policy is moved to the sanitized table.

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
  v_kind "char";
  v_columns integer;
BEGIN
  SELECT c.relkind INTO v_kind
  FROM pg_class c
  WHERE c.oid = to_regclass('public.public_profiles');
  IF v_kind IS DISTINCT FROM 'v' THEN
    RAISE EXCEPTION 'Expected public.public_profiles to be the current view; stop and inspect live state';
  END IF;

  IF to_regclass('public.public_profile_cards') IS NOT NULL THEN
    RAISE EXCEPTION 'public.public_profile_cards already exists; inspect for a prior partial run';
  END IF;

  SELECT count(*) INTO v_columns
  FROM information_schema.columns
  WHERE table_schema = 'public'
    AND table_name = 'profiles'
    AND column_name IN (
      'id', 'role', 'name', 'created_at', 'bio', 'location',
      'avatar_url', 'banner_url', 'skills', 'education', 'rating',
      'reviews', 'verified'
    );
  IF v_columns <> 13 THEN
    RAISE EXCEPTION 'Expected all 13 sanitized profile source columns';
  END IF;

  IF to_regclass('public.chats') IS NULL
     OR NOT EXISTS (
       SELECT 1 FROM pg_policies
       WHERE schemaname = 'public'
         AND tablename = 'chats'
         AND policyname = 'functional_chats_insert'
     ) THEN
    RAISE EXCEPTION 'Expected public.chats.functional_chats_insert policy';
  END IF;

  IF to_regprocedure('public.is_susanoo_admin()') IS NULL THEN
    RAISE EXCEPTION 'Expected public.is_susanoo_admin()';
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgrelid = 'public.profiles'::regclass
      AND tgname = 'profiles_sync_public_profile_cards'
      AND NOT tgisinternal
  ) THEN
    RAISE EXCEPTION 'Profile projection trigger already exists; inspect for a prior partial run';
  END IF;
END
$preflight$;

-- Serialize the snapshot and trigger installation against profile writes.
LOCK TABLE public.profiles IN SHARE ROW EXCLUSIVE MODE;

CREATE TABLE public.public_profile_cards AS
SELECT
  id, role, name, created_at, bio, location, avatar_url, banner_url,
  skills, education, rating, reviews, verified
FROM public.profiles
WITH NO DATA;

ALTER TABLE public.public_profile_cards
  ALTER COLUMN id SET NOT NULL,
  ADD CONSTRAINT public_profile_cards_pkey PRIMARY KEY (id),
  ADD CONSTRAINT public_profile_cards_profiles_fk
    FOREIGN KEY (id) REFERENCES public.profiles(id) ON DELETE CASCADE;

ALTER TABLE public.public_profile_cards ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.public_profile_cards FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.public_profile_cards TO anon, authenticated, service_role;

CREATE POLICY public_profile_cards_public_read
  ON public.public_profile_cards
  FOR SELECT
  TO anon, authenticated
  USING (true);

CREATE OR REPLACE FUNCTION public.sync_public_profile_cards()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $sync$
BEGIN
  INSERT INTO public.public_profile_cards (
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

REVOKE ALL ON FUNCTION public.sync_public_profile_cards()
  FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER profiles_sync_public_profile_cards
  AFTER INSERT OR UPDATE OF
    role, name, created_at, bio, location, avatar_url, banner_url,
    skills, education, rating, reviews, verified
  ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_public_profile_cards();

INSERT INTO public.public_profile_cards (
  id, role, name, created_at, bio, location, avatar_url, banner_url,
  skills, education, rating, reviews, verified
)
SELECT
  id, role, name, created_at, bio, location, avatar_url, banner_url,
  skills, education, rating, reviews, verified
FROM public.profiles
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

-- Preserve the existing chat authorization while removing its dependency on the
-- SECURITY DEFINER view. PostgreSQL tracks this policy against the safe table OID.
DROP POLICY functional_chats_insert ON public.chats;
CREATE POLICY functional_chats_insert
  ON public.chats
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_susanoo_admin()
    OR (
      user_id = (SELECT auth.uid())
      AND (
        (type = 'support'::text
          AND participants = ARRAY[(SELECT auth.uid())])
        OR (
          type = ANY (ARRAY['dm'::text, 'direct'::text])
          AND cardinality(participants) = 2
          AND participants[1] <> participants[2]
          AND coalesce(participants, '{}'::uuid[]) @> ARRAY[(SELECT auth.uid())]
          AND EXISTS (
            SELECT 1
            FROM public.public_profile_cards p
            WHERE p.id = ANY (participants)
              AND p.id <> (SELECT auth.uid())
              AND (
                p.role = 'developer'::text
                OR EXISTS (
                  SELECT 1
                  FROM public.projects pr
                  WHERE pr.client_id = p.id
                    AND pr.developer_id = (SELECT auth.uid())
                )
              )
          )
        )
      )
    )
  );

DO $postflight$
BEGIN
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.public_profile_cards'::regclass) THEN
    RAISE EXCEPTION 'RLS is not enabled on public_profile_cards';
  END IF;

  IF EXISTS (
    SELECT id, role, name, created_at, bio, location, avatar_url, banner_url,
           skills, education, rating, reviews, verified
    FROM public.profiles
    EXCEPT
    SELECT id, role, name, created_at, bio, location, avatar_url, banner_url,
           skills, education, rating, reviews, verified
    FROM public.public_profile_cards
  ) OR EXISTS (
    SELECT id, role, name, created_at, bio, location, avatar_url, banner_url,
           skills, education, rating, reviews, verified
    FROM public.public_profile_cards
    EXCEPT
    SELECT id, role, name, created_at, bio, location, avatar_url, banner_url,
           skills, education, rating, reviews, verified
    FROM public.profiles
  ) THEN
    RAISE EXCEPTION 'Public profile projection does not match profiles';
  END IF;

  IF has_table_privilege('anon', 'public.public_profile_cards', 'INSERT')
     OR has_table_privilege('anon', 'public.public_profile_cards', 'UPDATE')
     OR has_table_privilege('anon', 'public.public_profile_cards', 'DELETE')
     OR has_table_privilege('authenticated', 'public.public_profile_cards', 'INSERT')
     OR has_table_privilege('authenticated', 'public.public_profile_cards', 'UPDATE')
     OR has_table_privilege('authenticated', 'public.public_profile_cards', 'DELETE') THEN
    RAISE EXCEPTION 'Browser roles have a write grant on the public profile projection';
  END IF;

  IF has_function_privilege('anon', 'public.sync_public_profile_cards()', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.sync_public_profile_cards()', 'EXECUTE') THEN
    RAISE EXCEPTION 'Browser roles must not be able to execute the profile sync function';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'chats'
      AND policyname = 'functional_chats_insert'
      AND with_check ILIKE '%public_profile_cards%'
  ) THEN
    RAISE EXCEPTION 'Chat policy was not moved to the sanitized profile table';
  END IF;
END
$postflight$;

COMMIT;
