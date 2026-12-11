-- Read-only preflight for the public profile projection and legacy Storage move.
-- Run before applying any file in this packet. No paths or profile values are returned.

-- Current public_profiles object and profile row count.
SELECT
  c.relname,
  c.relkind,
  c.reloptions,
  c.relrowsecurity AS rls_enabled,
  (SELECT count(*) FROM public.profiles) AS profile_rows,
  (SELECT count(*) FROM public.public_profiles) AS current_public_profile_rows
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND c.relname = 'public_profiles';

-- Current database objects that depend on the view.
SELECT pg_describe_object(d.classid, d.objid, d.objsubid) AS dependent_object,
       d.deptype
FROM pg_depend d
WHERE d.refobjid = 'public.public_profiles'::regclass
ORDER BY 1;

-- Storage buckets and legacy object classification.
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
  count(*) AS object_count,
  sum(coalesce((metadata->>'size')::bigint, 0)) AS bytes,
  count(*) FILTER (
    WHERE EXISTS (
      SELECT 1 FROM storage.objects d
      WHERE d.bucket_id = source_objects.target_bucket
        AND d.name = source_objects.target_name
    )
  ) AS existing_target_paths,
  max(coalesce((metadata->>'size')::bigint, 0)) AS largest_object_bytes
FROM source_objects
GROUP BY target_bucket
ORDER BY target_bucket;

-- Public database URLs that currently reference the legacy public bucket.
SELECT 'profiles.avatar_url' AS reference_column,
       count(*) FILTER (WHERE avatar_url LIKE '%/object/public/project_files/%') AS legacy_urls,
       count(*) FILTER (
         WHERE avatar_url LIKE '%/object/public/project_files/%'
           AND split_part(avatar_url, '/object/public/project_files/', 2) IN (
             SELECT name FROM storage.objects WHERE bucket_id = 'project_files'
           )
       ) AS urls_matching_existing_objects
FROM public.profiles
UNION ALL
SELECT 'projects.cover_url',
       count(*) FILTER (WHERE cover_url LIKE '%/object/public/project_files/%'),
       count(*) FILTER (
         WHERE cover_url LIKE '%/object/public/project_files/%'
           AND split_part(cover_url, '/object/public/project_files/', 2) IN (
             SELECT name FROM storage.objects WHERE bucket_id = 'project_files'
           )
       )
FROM public.projects
ORDER BY 1;

-- Auth metadata fields that also reference the legacy bucket (counts only).
WITH metadata_sources AS (
  SELECT 'raw_user_meta_data'::text AS metadata_source, id, raw_user_meta_data AS metadata
  FROM auth.users
  UNION ALL
  SELECT 'raw_app_meta_data'::text, id, raw_app_meta_data
  FROM auth.users
)
SELECT m.metadata_source,
       e.key AS metadata_key,
       count(DISTINCT m.id) AS affected_users,
       count(*) AS legacy_url_values
FROM metadata_sources m
CROSS JOIN LATERAL jsonb_each_text(coalesce(m.metadata, '{}'::jsonb)) e
WHERE e.value ILIKE '%/object/public/project_files/%'
GROUP BY m.metadata_source, e.key
ORDER BY m.metadata_source, e.key;

-- Policies currently mentioning either legacy or private project files.
SELECT policyname, permissive, cmd, roles
FROM pg_policies
WHERE schemaname = 'storage'
  AND tablename = 'objects'
  AND (coalesce(qual, '') || ' ' || coalesce(with_check, '')) ILIKE '%project_files%'
ORDER BY policyname;
