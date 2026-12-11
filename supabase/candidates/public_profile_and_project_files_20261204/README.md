# Susanoo public profile and project_files migration

Candidate for project dgbubqnzzttdkmlnifsa (SUSANOO). These files are prepared for manual application. No production writes or object copies were performed while preparing them.

## What the migration changes

- Replaces the public_profiles SECURITY DEFINER view with a regular table that has RLS enabled. Only the existing public card fields and banner_url are stored there. The old client-facing read shape remains available, and banner_url is included because the developer detail page reads it.
- Keeps the public profile data publicly readable through one explicit SELECT policy. Browser roles receive no INSERT, UPDATE, or DELETE grants. A pinned-search-path trigger keeps the projection synchronized with profiles.
- Moves the 37 avatar/banner/profile/project images into susanoo_public_assets/legacy_migrated/...
- Copies the 21 remaining source objects into project_files_private at their existing paths. The admin deploy route already reads from both the legacy and private buckets, and the deploy path downloads source files server-side before sending them to Vercel.
- Updates the eight known database URLs only after copy verification, removes the old broad project_files Storage policies, adds a restrictive read fence, and marks project_files private.
- Retains all 58 original objects in project_files as a private recovery copy. No deletion is part of this packet.

Supabase Storage supports server-side cross-bucket copy through the Storage API; the API requires source read and destination insert privileges. This script accepts the current SUPABASE_SECRET_KEY (sb_secret_...) and retains SUPABASE_SERVICE_ROLE_KEY only as a legacy fallback. Either key is highly privileged; the script never prints it and verifies destination sizes before it reports success. See [Supabase Copy Objects](https://supabase.com/docs/guides/storage/management/copy-move-objects) and [Supabase API keys](https://supabase.com/docs/guides/getting-started/api-keys).

## Apply order

1. Run 00_preflight_readonly.sql in the SUSANOO SQL Editor. The reviewed live baseline is: public_profiles is a definer view; its only database dependency is the chat insert policy; there are 58 legacy objects (37 media and 21 source/test files); there are zero planned target path collisions; 4 profile avatar plus 4 project cover URLs match existing objects; and 4 Auth avatar plus 2 Auth banner metadata URLs also match verified public asset copies.
2. For every write SQL file (01, 02, 03, and 04), independently confirm the Dashboard project ref is dgbubqnzzttdkmlnifsa and the database is postgres. Immediately after BEGIN, uncomment/add the transaction-local line shown in that file: SET LOCAL susanoo.compatibility.approved_database = 'postgres';. Then use the normal Run action. Do not use the Table Editor “Run and enable RLS” shortcut; these SQL files enable RLS explicitly.
3. Apply 01_public_profiles_prepare.sql as one file. It creates the sanitized RLS table and sync trigger, backfills it while briefly locking profile writes, and moves the chat policy to the new table. The old view remains in place for the app during this step.
4. If step 3 succeeds, apply 02_public_profiles_swap.sql as one file. It replaces the view with the table inside a transaction. If a SQL Editor error occurs, stop and inspect the live catalog before retrying; do not replay a file blindly.
5. Apply 03_storage_prepare.sql. It raises the public image bucket limit from 5 MiB to 10 MiB, after checking the source count, MIME types, target buckets, and collisions. It does not make the old bucket private.
6. In a terminal at the repository root, set SUPABASE_URL and SUPABASE_SECRET_KEY for this session. Use a value from the Dashboard's Secret keys section (the key value beginning with sb_secret_; the label may be default or secret2). Do not use either Publishable key, and do not paste the secret into chat or commit it. The script rejects a URL that does not match this project ref.

   Run the dry-run first:

   ~~~powershell
   node supabase/candidates/public_profile_and_project_files_20261204/migrate_project_files.mjs --dry-run
   ~~~

   Confirm it reports 58 source objects, 37 images, 21 private files, zero text references to the old public bucket, and zero target collisions. Then copy and verify:

   ~~~powershell
   node supabase/candidates/public_profile_and_project_files_20261204/migrate_project_files.mjs --apply
   ~~~

   If copying stops partway through, leave project_files public and rerun the dry-run. After confirming any existing targets are partial copies from this run and have matching sizes, resume with:

   ~~~powershell
   node supabase/candidates/public_profile_and_project_files_20261204/migrate_project_files.mjs --resume
   ~~~

   The script is copy-only. It does not update database URLs, change bucket visibility, or delete source objects. It inspects text objects in memory; if any contain a legacy public URL, it stops before copying and prints only the count.
7. Only after the script reports all 58 destination objects verified, apply 04_storage_finalize.sql. In one transaction it checks the copies and URLs, updates profile/project image URLs and Auth avatar/banner metadata URLs while preserving other metadata, scans public-schema text values for any remaining old public URLs, removes the public policies, adds the restrictive read fence, and sets project_files private. Unknown references abort the transaction before those access changes.
8. Run 05_postflight_readonly.sql. Expected result: public_profiles is a regular table with RLS enabled and the same row count as profiles; all 58 source objects have matching destination sizes; the old public URLs are gone; project_files is private; and the old public policy names are absent.

## Stop conditions

- Any preflight count, object classification, target collision, MIME type, bucket setting, or URL match differs from the reviewed baseline.
- The dry-run finds a URL to the old public bucket inside HTML or another text object.
- Any SQL file errors. The previous SQL Editor rollout showed that an error can occur after earlier statements have committed; reconcile the live catalog before retrying.
- The copy reports a size mismatch or a partial failure. Keep the legacy bucket public until the script resumes and verifies every destination.

After the postflight passes, do browser smoke checks for developer cards and banners, profile avatars, project covers, chat creation, and the admin deploy flow. Do those checks before considering removal of the now-private source copies.
