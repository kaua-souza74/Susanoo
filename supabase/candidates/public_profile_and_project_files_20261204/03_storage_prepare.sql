-- Phase 1 for Storage: raise the public image bucket limit before copying.
-- This does not change project_files visibility or move any object.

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
  v_source_public boolean;
  v_private_public boolean;
  v_assets_public boolean;
  v_source_count bigint;
  v_media_count bigint;
  v_other_count bigint;
  v_max_bytes bigint;
  v_private_limit bigint;
  v_assets_mimes text[];
BEGIN
  SELECT public INTO v_source_public
  FROM storage.buckets WHERE id = 'project_files';
  SELECT public INTO v_private_public
  FROM storage.buckets WHERE id = 'project_files_private';
  SELECT public, file_size_limit, allowed_mime_types
  INTO v_assets_public, v_max_bytes, v_assets_mimes
  FROM storage.buckets WHERE id = 'susanoo_public_assets';

  IF v_source_public IS DISTINCT FROM true
     OR v_private_public IS DISTINCT FROM false
     OR v_assets_public IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Storage bucket configuration changed; inspect 00_preflight_readonly.sql results';
  END IF;

  SELECT count(*),
         count(*) FILTER (
           WHERE split_part(name, '/', 1) IN ('avatars', 'banners', 'profiles', 'projects')
         ),
         count(*) FILTER (
           WHERE split_part(name, '/', 1) NOT IN ('avatars', 'banners', 'profiles', 'projects')
         ),
         max(coalesce((metadata->>'size')::bigint, 0))
  INTO v_source_count, v_media_count, v_other_count, v_max_bytes
  FROM storage.objects
  WHERE bucket_id = 'project_files';

  IF v_source_count <> 58 OR v_media_count <> 37 OR v_other_count <> 21 THEN
    RAISE EXCEPTION 'Legacy object inventory changed; stop and rerun the read-only preflight';
  END IF;

  IF v_max_bytes > 10485760 THEN
    RAISE EXCEPTION 'A public image is larger than the planned 10 MiB target limit';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM storage.objects s
    WHERE s.bucket_id = 'project_files'
      AND EXISTS (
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
      )
  ) THEN
    RAISE EXCEPTION 'A target path already exists; inspect the dry-run before copying';
  END IF;

  SELECT file_size_limit INTO v_private_limit
  FROM storage.buckets WHERE id = 'project_files_private';
  IF v_private_limit IS NOT NULL AND v_private_limit < v_max_bytes THEN
    RAISE EXCEPTION 'Private project bucket limit is smaller than a source object';
  END IF;

  IF v_assets_mimes IS NOT NULL
     AND (
       NOT ('image/jpeg' = ANY(v_assets_mimes))
       OR NOT ('image/png' = ANY(v_assets_mimes))
     ) THEN
    RAISE EXCEPTION 'Public asset bucket does not allow all legacy image MIME types';
  END IF;
END
$preflight$;

UPDATE storage.buckets
SET file_size_limit = 10485760
WHERE id = 'susanoo_public_assets'
  AND file_size_limit IS NOT NULL
  AND file_size_limit < 10485760;

COMMIT;
