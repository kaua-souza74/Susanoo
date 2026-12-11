-- Phase 3 for Storage: verify every copy, switch database URLs, and close the
-- legacy public bucket. Run only after the copy script reports verified copies.
-- Source objects are retained in project_files as a private recovery copy.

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

DO $copy_gate$
DECLARE
  v_source_count bigint;
  v_unverified_count bigint;
  v_max_image_bytes bigint;
  v_max_private_bytes bigint;
  v_public_asset_limit bigint;
  v_private_bucket_limit bigint;
BEGIN
  SELECT count(*) INTO v_source_count
  FROM storage.objects WHERE bucket_id = 'project_files';

  SELECT max(coalesce((metadata->>'size')::bigint, 0))
  INTO v_max_image_bytes
  FROM storage.objects
  WHERE bucket_id = 'project_files'
    AND split_part(name, '/', 1) IN ('avatars', 'banners', 'profiles', 'projects');

  SELECT max(coalesce((metadata->>'size')::bigint, 0))
  INTO v_max_private_bytes
  FROM storage.objects
  WHERE bucket_id = 'project_files'
    AND split_part(name, '/', 1) NOT IN ('avatars', 'banners', 'profiles', 'projects');

  IF NOT EXISTS (
    SELECT 1 FROM storage.buckets
    WHERE id = 'susanoo_public_assets' AND public = true
  ) OR NOT EXISTS (
    SELECT 1 FROM storage.buckets
    WHERE id = 'project_files_private' AND public = false
  ) THEN
    RAISE EXCEPTION 'A destination bucket is missing or has the wrong public/private setting';
  END IF;

  SELECT file_size_limit INTO v_public_asset_limit
  FROM storage.buckets WHERE id = 'susanoo_public_assets';
  SELECT file_size_limit INTO v_private_bucket_limit
  FROM storage.buckets WHERE id = 'project_files_private';

  IF v_public_asset_limit IS NOT NULL AND v_public_asset_limit < v_max_image_bytes THEN
    RAISE EXCEPTION 'The public asset bucket limit is below the largest source image';
  END IF;

  IF v_private_bucket_limit IS NOT NULL AND v_private_bucket_limit < v_max_private_bytes THEN
    RAISE EXCEPTION 'The private project bucket limit is below the largest source file';
  END IF;

  SELECT count(*) INTO v_unverified_count
  FROM storage.objects s
  WHERE s.bucket_id = 'project_files'
    AND NOT EXISTS (
      SELECT 1
      FROM storage.objects d
      WHERE d.bucket_id = CASE
        WHEN split_part(s.name, '/', 1) IN ('avatars', 'banners', 'profiles', 'projects')
          THEN 'susanoo_public_assets'
        ELSE 'project_files_private'
      END
        AND d.name = CASE
          WHEN split_part(s.name, '/', 1) IN ('avatars', 'banners', 'profiles', 'projects')
            THEN 'legacy_migrated/' || s.name
          ELSE s.name
        END
        AND coalesce((d.metadata->>'size')::bigint, 0)
            = coalesce((s.metadata->>'size')::bigint, 0)
    );

  IF v_source_count <> 58 OR v_unverified_count <> 0 THEN
    RAISE EXCEPTION 'Storage copy verification failed; do not make project_files private';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.avatar_url LIKE '%/object/public/project_files/%'
      AND NOT EXISTS (
        SELECT 1
        FROM storage.objects s
        JOIN storage.objects d
          ON d.bucket_id = 'susanoo_public_assets'
         AND d.name = 'legacy_migrated/' || s.name
        WHERE s.bucket_id = 'project_files'
          AND s.name = split_part(p.avatar_url, '/object/public/project_files/', 2)
      )
  ) OR EXISTS (
    SELECT 1
    FROM public.projects p
    WHERE p.cover_url LIKE '%/object/public/project_files/%'
      AND NOT EXISTS (
        SELECT 1
        FROM storage.objects s
        JOIN storage.objects d
          ON d.bucket_id = 'susanoo_public_assets'
         AND d.name = 'legacy_migrated/' || s.name
        WHERE s.bucket_id = 'project_files'
          AND s.name = split_part(p.cover_url, '/object/public/project_files/', 2)
      )
  ) THEN
    RAISE EXCEPTION 'A profile or project URL has no verified public asset copy';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM auth.users u
    CROSS JOIN LATERAL (VALUES
      ('avatar_url'::text, u.raw_user_meta_data->>'avatar_url'),
      ('banner_url'::text, u.raw_user_meta_data->>'banner_url')
    ) AS metadata_refs(metadata_key, url)
    WHERE metadata_refs.url LIKE '%/object/public/project_files/%'
      AND NOT EXISTS (
        SELECT 1
        FROM storage.objects s
        JOIN storage.objects d
          ON d.bucket_id = 'susanoo_public_assets'
         AND d.name = 'legacy_migrated/' || s.name
         AND coalesce((d.metadata->>'size')::bigint, 0)
             = coalesce((s.metadata->>'size')::bigint, 0)
        WHERE s.bucket_id = 'project_files'
          AND s.name = split_part(metadata_refs.url, '/object/public/project_files/', 2)
      )
  ) THEN
    RAISE EXCEPTION 'An Auth avatar or banner URL has no verified public asset copy';
  END IF;

  -- The old policies were explicitly scoped to the legacy project_files bucket.
  IF EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE schemaname = 'storage'
      AND tablename = 'objects'
      AND policyname IN (
        'Public Delete Deploy',
        'Public Display Deploy',
        'Public Update Deploy',
        'Public Upload Deploy'
      )
      AND (
        permissive <> 'PERMISSIVE'
        OR roles <> ARRAY['public']::name[]
        OR (
          policyname = 'Public Delete Deploy'
          AND (cmd <> 'DELETE' OR coalesce(qual, '') NOT ILIKE '%bucket_id = ''project_files''%')
        )
        OR (
          policyname = 'Public Display Deploy'
          AND (cmd <> 'SELECT' OR coalesce(qual, '') NOT ILIKE '%bucket_id = ''project_files''%')
        )
        OR (
          policyname = 'Public Update Deploy'
          AND (cmd <> 'UPDATE' OR coalesce(qual, '') NOT ILIKE '%bucket_id = ''project_files''%')
        )
        OR (
          policyname = 'Public Upload Deploy'
          AND (cmd <> 'INSERT' OR coalesce(with_check, '') NOT ILIKE '%bucket_id = ''project_files''%')
        )
      )
  ) THEN
    RAISE EXCEPTION 'A legacy public Storage policy no longer matches the reviewed definition';
  END IF;
END
$copy_gate$;

-- Update only the known public URL columns. The profile trigger keeps the public
-- profile projection in sync.
UPDATE public.profiles
SET avatar_url = replace(
  avatar_url,
  '/object/public/project_files/',
  '/object/public/susanoo_public_assets/legacy_migrated/'
)
WHERE avatar_url LIKE '%/object/public/project_files/%';

UPDATE public.projects
SET cover_url = replace(
  cover_url,
  '/object/public/project_files/',
  '/object/public/susanoo_public_assets/legacy_migrated/'
)
WHERE cover_url LIKE '%/object/public/project_files/%';

-- Keep the Auth user metadata URLs in sync too. Only these two URL fields are
-- changed; all other metadata keys and values are preserved.
UPDATE auth.users
SET raw_user_meta_data =
  coalesce(raw_user_meta_data, '{}'::jsonb)
  || jsonb_strip_nulls(jsonb_build_object(
    'avatar_url',
      CASE
        WHEN raw_user_meta_data->>'avatar_url' LIKE '%/object/public/project_files/%'
          THEN replace(
            raw_user_meta_data->>'avatar_url',
            '/object/public/project_files/',
            '/object/public/susanoo_public_assets/legacy_migrated/'
          )
      END,
    'banner_url',
      CASE
        WHEN raw_user_meta_data->>'banner_url' LIKE '%/object/public/project_files/%'
          THEN replace(
            raw_user_meta_data->>'banner_url',
            '/object/public/project_files/',
            '/object/public/susanoo_public_assets/legacy_migrated/'
          )
      END
  )),
  updated_at = now()
WHERE raw_user_meta_data->>'avatar_url' LIKE '%/object/public/project_files/%'
   OR raw_user_meta_data->>'banner_url' LIKE '%/object/public/project_files/%';

DO $url_gate$
DECLARE
  r record;
  v_matches bigint;
BEGIN
  IF to_regclass('auth.users') IS NOT NULL AND EXISTS (
    SELECT 1
    FROM auth.users
    WHERE coalesce(raw_user_meta_data::text, '') ILIKE '%/object/public/project_files/%'
       OR coalesce(raw_app_meta_data::text, '') ILIKE '%/object/public/project_files/%'
  ) THEN
    RAISE EXCEPTION 'Legacy public Storage URL remains in auth user metadata';
  END IF;

  -- Scan all text-like values in public base tables and views. Unknown references
  -- stop this transaction before any legacy access policy or bucket flag changes.
  FOR r IN
    SELECT c.table_schema, c.table_name, c.column_name
    FROM information_schema.columns c
    JOIN information_schema.tables t
      ON t.table_schema = c.table_schema
     AND t.table_name = c.table_name
    WHERE c.table_schema = 'public'
      AND t.table_type IN ('BASE TABLE', 'VIEW')
      AND c.data_type IN ('text', 'character varying', 'character', 'json', 'jsonb', 'ARRAY')
  LOOP
    EXECUTE format(
      'SELECT count(*) FROM %I.%I WHERE %I::text ILIKE %L OR %I::text ILIKE %L',
      r.table_schema, r.table_name, r.column_name,
      '%/storage/v1/object/public/project_files/%',
      r.column_name, '%/object/public/project_files/%'
    ) INTO v_matches;

    IF v_matches > 0 THEN
      RAISE EXCEPTION 'Legacy public Storage URL remains in %.%.%', r.table_schema, r.table_name, r.column_name;
    END IF;
  END LOOP;
END
$url_gate$;

-- Remove the old broad policies and add a restrictive read fence as defense in
-- depth. The remaining project_files objects are accessible only through the
-- service-role admin route until a later, explicitly authorized cleanup.
DROP POLICY IF EXISTS "Public Delete Deploy" ON storage.objects;
DROP POLICY IF EXISTS "Public Display Deploy" ON storage.objects;
DROP POLICY IF EXISTS "Public Update Deploy" ON storage.objects;
DROP POLICY IF EXISTS "Public Upload Deploy" ON storage.objects;
DROP POLICY IF EXISTS p0c11_guard_project_files_select ON storage.objects;

CREATE POLICY p0c11_guard_project_files_select
  ON storage.objects
  AS RESTRICTIVE
  FOR SELECT
  TO anon, authenticated
  USING (bucket_id <> 'project_files'::text);

UPDATE storage.buckets
SET public = false
WHERE id = 'project_files';

DO $postflight$
BEGIN
  IF (SELECT public FROM storage.buckets WHERE id = 'project_files') IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'The legacy project_files bucket is still public';
  END IF;

  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'storage.objects'::regclass) THEN
    RAISE EXCEPTION 'RLS is not enabled on storage.objects';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE schemaname = 'storage'
      AND tablename = 'objects'
      AND policyname IN (
        'Public Delete Deploy',
        'Public Display Deploy',
        'Public Update Deploy',
        'Public Upload Deploy'
      )
  ) THEN
    RAISE EXCEPTION 'A legacy broad project_files Storage policy remains';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE schemaname = 'storage'
      AND tablename = 'objects'
      AND policyname = 'p0c11_guard_project_files_select'
      AND permissive = 'RESTRICTIVE'
      AND cmd = 'SELECT'
  ) THEN
    RAISE EXCEPTION 'The restrictive project_files read fence is missing';
  END IF;
END
$postflight$;

COMMIT;
