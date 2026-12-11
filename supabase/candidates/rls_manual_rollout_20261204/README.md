# Susanoo RLS manual rollout — 2026-12-04

**Status: candidate, not release-approved. The assistant made no production writes; the user began a manual production execution on 2026-12-04.**

## Current execution status — 2026-12-04

The manual execution of the functional candidate returned `relation "p0p3_work_acl_snapshot" does not exist`. A read-only reconciliation now confirms its important live postconditions: all 21 current public base tables have RLS enabled (zero without RLS), the six originally open tables have their intended row-scoped policies, service-role access remains on server tables, and the private attachment/delivery buckets are private. `marketplace_seller_requests` is still absent; it belongs to the separate second candidate. The P0-P3 check uses a temporary table declared `ON COMMIT DROP`, which did not survive to its later check in this execution path. **Do not rerun the functional candidate and do not click a dashboard “Run and enable RLS” shortcut.** The live state has been reconciled; continue only with the separate seller-request candidate after its preflight.

`message_attachments` is intentionally narrower than the original candidate: the app reads metadata in the browser but inserts/deletes through server routes using `service_role`. The live table therefore grants authenticated users SELECT only, and service_role performs mutations. The local candidate and postflight now reflect this least-privilege path.

The candidate's original “single atomic transaction” description is not reliable for this execution path: the observed error did not roll back the earlier DDL. Treat any SQL Editor error as potentially partial until the live catalog is checked.

Target: Supabase project `dgbubqnzzttdkmlnifsa` (`SUSANOO`). This packet is based on read-only catalog and aggregate checks run on 2026-12-04.

## Confirmed live state

- All 21 current public base tables have RLS enabled; a catalog-wide check found zero tables without RLS. The six originally unrestricted tables now have row-scoped policies, including member-only reads for `tasks` and `timeline_steps` and context-scoped reads for `messages`.
- Five internal tables have RLS enabled with no policies and no `anon` or `authenticated` privileges. They are service-role-only; the Advisor reports these as informational findings.
- `message_attachments` grants authenticated users SELECT only. The app's browser code reads attachment metadata; server routes write/delete it using `service_role`. This is the intended least-privilege state and is reflected in the local candidate and postflight.
- The attachment tables, RPCs, and private Storage buckets from the functional candidate are present. `marketplace_seller_requests` and its request/review RPCs are absent; these belong to the separate seller-request candidate.
- `public_profiles` remains a publicly readable `SECURITY DEFINER` view, not a table. RLS cannot be enabled directly on it; its view design remains a separate review item.
- The `chat_attachments` bucket is now private; the new attachment/delivery/source buckets are private. `project_files` remains public and mixed: 58 objects (about 67 MB), 37 under known media prefixes, 20 with UUID roots (5 matching current project IDs and 15 not matching), and one test-path object. A separate path/reference review and controlled migration are required before making it private.
- `profiles.banner_url` exists. The functional candidate's fingerprint was updated to include that known recovery column.

## Original apply order — paused after partial execution

1. Confirm the Supabase dashboard is on project `dgbubqnzzttdkmlnifsa`; retain a current recovery point and complete the runbook's recovery and write-freeze gates.
2. Deploy and verify the compatible app/Bridge with the security write freeze enabled.
3. The functional candidate is already reflected in the live catalog. Do not replay it; its failed temporary-table comparison is replaced by the read-only reconciliation recorded above.
4. Apply [`marketplace_seller_requests_candidate.sql`](../marketplace_seller_requests_candidate.sql) only after confirming the Dashboard target and adding its transaction-local approval line after `BEGIN;`. It now checks dependencies and absence of prior seller-request objects before creating anything.
5. Run [`postflight_readonly.sql`](./postflight_readonly.sql) after the seller-request candidate. Only after that passes should we run synthetic-user write tests and verify each test leaves no fixtures behind.

Do not combine this packet with `susanoo_compatibility_candidate.sql`, `marketplace_templates_rls_candidate.sql`, the standalone Commerce Phase 1A migrations, or the standalone P0-C6/P0-C7.1/P0-C8 migrations. The consolidated candidate subsumes overlapping changes and checks for the original storage/catalog fingerprint; mixing tracks can cause duplicate objects, policy drift, or an intentional preflight stop. Do not re-run `admin_profile_token_recovery_candidate.sql`; its postconditions were already confirmed.

## Still open before calling the whole release secure

- The project-level `project_files` bucket is still public and contains 58 objects (about 67 MB): 37 under known media prefixes, 20 with UUID roots (5 matching current project IDs and 15 not matching), and one test-path object. This is a mixed public/private legacy namespace. The functional candidate preserves existing URLs and freezes legacy writes; it does not classify, move, or delete these objects. A separate path/reference review and controlled migration are required before making that bucket private.
- The `public_profiles` view remains a SECURITY DEFINER view. Its public projection is currently limited to card fields, but the Supabase advisor will continue to flag it until a reviewed view/table design replaces it.
- The P0 rollout runbook still requires a synchronized recovery point, restore gate, Bridge deployment, and controlled write-freeze sequence. The live catalog checks do not prove those operational gates.

The functional SQL file is historical and must not be replayed. The seller-request SQL remains a candidate for manual application after the operational gates pass. This README records the observed live state; the assistant made no remote writes.
