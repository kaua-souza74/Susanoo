-- Read-only postflight after phases 01, 02, 03, and 04.

SELECT
  c.relname,
  c.relkind,
  c.relrowsecurity AS rls_enabled,
  (SELECT count(*) FROM public.profiles) AS profile_rows,
  (SELECT count(*) FROM public.public_profiles) AS public_profile_rows
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND c.relname = 'public_profiles';

SELECT policyname, permissive, cmd, roles
FROM pg_policies
WHERE schemaname = 'public'
  AND tablename = 'public_profiles'
ORDER BY policyname;

SELECT id, public, file_size_limit, allowed_mime_types
FROM storage.buckets
WHERE id IN ('project_files', 'project_files_private', 'susanoo_public_assets')
ORDER BY id;

WITH source_objects AS (
  SELECT
    name,
    metadata,
    CASE
      WHEN split_part(name, '/', 1) IN ('avatars', 'banners', 'profiles', 'projects')
        THEN 'susanoo_public_assets'
      ELSE 'project_files_private'
    END AS target_bucket,
    CASE
      WHEN split_part(name, '/', 1) IN ('avatars', 'banners', 'profiles', 'projects')
        THEN 'legacy_migrated/' || name
      ELSE name
    END AS target_name
  FROM storage.objects
  WHERE bucket_id = 'project_files'
)
SELECT
  target_bucket,
  count(*) AS source_count,
  count(*) FILTER (
    WHERE EXISTS (
      SELECT 1 FROM storage.objects d
      WHERE d.bucket_id = source_objects.target_bucket
        AND d.name = source_objects.target_name
        AND coalesce((d.metadata->>'size')::bigint, 0)
            = coalesce((source_objects.metadata->>'size')::bigint, 0)
    )
  ) AS copied_and_size_verified
FROM source_objects
GROUP BY target_bucket
ORDER BY target_bucket;

SELECT 'profiles.avatar_url' AS reference_column,
       count(*) FILTER (WHERE avatar_url LIKE '%/object/public/project_files/%') AS remaining_legacy_urls
FROM public.profiles
UNION ALL
SELECT 'projects.cover_url',
       count(*) FILTER (WHERE cover_url LIKE '%/object/public/project_files/%')
FROM public.projects
ORDER BY 1;

WITH metadata_sources AS (
  SELECT 'raw_user_meta_data'::text AS metadata_source, id, raw_user_meta_data AS metadata
  FROM auth.users
  UNION ALL
  SELECT 'raw_app_meta_data'::text, id, raw_app_meta_data
  FROM auth.users
)
SELECT m.metadata_source,
       e.key AS metadata_key,
       count(DISTINCT m.id) AS users_with_legacy_urls,
       count(*) AS remaining_legacy_url_values
FROM metadata_sources m
CROSS JOIN LATERAL jsonb_each_text(coalesce(m.metadata, '{}'::jsonb)) e
WHERE e.value ILIKE '%/object/public/project_files/%'
GROUP BY m.metadata_source, e.key
ORDER BY m.metadata_source, e.key;

SELECT policyname, permissive, cmd, roles
FROM pg_policies
WHERE schemaname = 'storage'
  AND tablename = 'objects'
  AND policyname IN (
    'Public Delete Deploy',
    'Public Display Deploy',
    'Public Update Deploy',
    'Public Upload Deploy',
    'p0c11_guard_project_files_select'
  )
ORDER BY policyname;
