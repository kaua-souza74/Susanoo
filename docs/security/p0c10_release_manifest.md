# P0-C10.1 — Release Changeset Manifest

Status: review-only allowlist. Exact paths under Production migrations, Production application files, Repository hygiene, and Test files, plus this manifest, are staged for review only. Nothing has been committed, deployed, or applied remotely.

## Production migrations (exactly these eight)

1. `supabase/migrations/20260922140000_commerce_phase_1a_expand_private_deliveries.sql`
2. `supabase/migrations/20260922140100_commerce_phase_1a_contract_marketplace_rls.sql`
3. `supabase/migrations/20260927184500_p0c6_enable_rls_on_exposed_public_tables.sql`
4. `supabase/migrations/20260927190000_p0c71_message_context_xor.sql`
5. `supabase/migrations/20260927213000_p0c82_private_chat_attachments.sql`
6. `supabase/migrations/20260927214000_p0c83_attachment_pipeline_and_project_files.sql`
7. `supabase/migrations/20260927215000_p0c84_public_private_storage_split.sql`
8. `supabase/migrations/20260927220000_p0c85_isolated_preview_registry.sql`

The two local snapshot/fidelity migrations are excluded. The previously applied welcome, payment-orders, and P0-C2 migrations are not part of this release allowlist.

## Production application files

### Security runtime and APIs

- `src/app/api/chat/attachments/delete-message/route.ts`
- `src/app/api/chat/attachments/finalize/route.ts`
- `src/app/api/chat/attachments/prepare/route.ts`
- `src/app/api/chat/attachments/urls/route.ts`
- `src/app/api/chat/leave/route.ts`
- `src/app/api/admin/chat/[id]/route.ts`
- `src/app/api/admin/clients/[id]/projects/route.ts`
- `src/app/api/admin/clients/route.ts`
- `src/app/api/admin/marketplace/templates/[id]/route.ts`
- `src/app/api/admin/marketplace/templates/route.ts`
- `src/app/api/admin/projects/[id]/route.ts`
- `src/app/api/admin/projects/route.ts`
- `src/app/api/admin/storage/cleanup/route.ts`
- `src/app/api/admin/team/route.ts`
- `src/lib/admin/access.ts`
- `src/lib/admin/auth.ts`
- `src/lib/admin/server.ts`
- `src/lib/chat/attachment-validation.d.mts`
- `src/lib/chat/attachment-validation.mjs`
- `src/lib/chat/attachments-client.ts`
- `src/lib/chat/attachments-constants.ts`
- `src/lib/chat/attachments-server.ts`
- `src/lib/commerce/account-role.ts`
- `src/lib/commerce/legacy-route.ts`
- `src/lib/commerce/marketplace-route.ts`
- `src/components/chat/PrivateAttachmentImage.tsx`
- `src/app/preview/[id]/page.tsx` (delete the old public preview route)

### Production UI and functional dependencies in the current build

- `src/app/(auth)/login/page.tsx`
- `src/app/(workspace)/chat/page.tsx`
- `src/app/(workspace)/developers/[id]/page.tsx`
- `src/app/(workspace)/developers/page.tsx`
- `src/app/(workspace)/kanban/[id]/page.tsx`
- `src/app/(workspace)/layout.tsx`
- `src/app/(workspace)/profile/page.tsx`
- `src/app/(workspace)/projects/page.tsx`
- `src/app/(workspace)/requests/page.tsx`
- `src/app/(workspace)/settings/page.tsx`
- `src/app/(workspace)/timeline/page.tsx`
- `src/app/admin/chat/page.tsx`
- `src/app/admin/clients/page.tsx`
- `src/app/admin/deploy/page.tsx`
- `src/app/admin/marketplace/page.tsx`
- `src/app/admin/tasks/page.tsx`
- `src/app/admin/timeline/page.tsx`
- `src/app/dashboard/DashboardRoleGate.tsx`
- `src/app/dashboard/chat/page.tsx`
- `src/app/dashboard/checkout/page.tsx`
- `src/app/dashboard/developers/[id]/page.tsx`
- `src/app/dashboard/developers/page.tsx`
- `src/app/dashboard/kanban/[id]/page.tsx`
- `src/app/dashboard/layout.tsx`
- `src/app/dashboard/page.tsx`
- `src/app/dashboard/profile/page.tsx`
- `src/app/dashboard/projects/page.tsx`
- `src/app/dashboard/requests/page.tsx`
- `src/app/dashboard/settings/page.tsx`
- `src/app/dashboard/timeline/page.tsx`
- `src/app/marketplace/MarketplaceRoleGate.tsx`
- `src/app/marketplace/page.tsx`
- `src/app/welcome/page.tsx`
- `src/components/AddSiteForm.tsx`
- `src/components/CustomSiteRequestModal.tsx`
- `src/components/DashboardHeaderActions.tsx`
- `src/components/admin/AdminShell.tsx`
- `src/components/dashboard/DeveloperDashboardPage.tsx`
- `src/components/developers/DeveloperCard.tsx`
- `src/components/marketplace/MarketplacePage.tsx`
- `src/components/ui/publish-marketplace-modal.tsx`
- `src/components/workspace/ChatPage.tsx`
- `src/components/workspace/ClientDevelopersGate.tsx`
- `src/components/workspace/DeveloperDetailPage.tsx`
- `src/components/workspace/DevelopersPage.tsx`
- `src/components/workspace/DiscoverWorkspace.tsx`
- `src/components/workspace/KanbanPage.tsx`
- `src/components/workspace/ProfilePage.tsx`
- `src/components/workspace/ProjectsPage.tsx`
- `src/components/workspace/RequestsPage.tsx`
- `src/components/workspace/SettingsPage.tsx`
- `src/components/workspace/TimelinePage.tsx`
- `src/components/workspace/WorkspaceRouteGate.tsx`
- `src/lib/account.ts`
- `src/lib/vercel.ts`

These UI files are explicit because the current app build routes through the workspace components and uses the new attachment, admin, project-file, marketplace, and preview flows. This list is not permission to include other files under those directories.

## Repository hygiene

- `.gitignore` — ignore `.security-staging/` and `/supabase/.temp/`; repository-only hygiene, not runtime.

## Test files (separate from production runtime)

- `supabase/tests/p0c6_rls.test.sql`
- `tests/admin-endpoints-security.test.mjs`
- `tests/chat-attachment-pipeline-contract.test.mjs`
- `tests/chat-attachment-validation.test.mjs`
- `tests/commerce-phase-1a.test.mjs`
- `tests/p0c2-adversarial.test.mjs`
- `tests/p0c3-audit.test.mjs`
- `tests/p0c6-rls-contract.test.mjs`
- `tests/route-architecture.test.mjs`
- `tests/security/local-network-guard-preload.mjs`
- `tests/security/local-network-guard.mjs`
- `tests/security/local-network-guard.test.mjs`
- `tests/security/run-local-next-build.ps1`
- `tests/security/run-local-security-test.mjs`
- `tests/security/run-local-security-test.ps1`
- `tests/security/start-local-app.ps1`

Tests are optional commit content and must remain a separate review decision from the runtime allowlist. The local-only SQL preflight under `supabase/preflight/` is an operator aid, not a migration.

## Excluded staging and local files

- `.security-staging/**`, including `20260920222001_current_production_snapshot.sql` and `20260920222002_local_test_fidelity_acl_auth_trigger.sql`
- `supabase/.temp/**` (local CLI metadata; ignored locally, not removed)
- `.env*`, including `.env.local`
- local Docker state/secrets and ephemeral Auth/Storage fixtures
- generated test result JSON, logs, JWTs, passwords, signed URL tokens, and temporary environment files
- historical migrations outside the eight-item production allowlist

## Manual review / not in this release allowlist

- `docs/security/P0-C8.5-verified-remote-preflight.md`
- `docs/security/P0-C9-staging-test-plan.md`
- `supabase/preflight/p0c9_read_only_preflight.sql`
- this review-only manifest

## Unrelated / pre-existing work

No file has been discarded or reset. Current Git state does not establish which remaining work predates P0-C10.1. Any changed/untracked path not explicitly listed above is excluded pending manual review; do not use `git add -A` or `git add .`.

## P0-C10.1 local verification

- External read-only status supplied for this phase: auth trigger present; three prior migration versions applied; the eight release migrations pending; message/cart/legacy ZIP prechecks returned zero blockers.
- Current legacy Storage inventory supplied for this phase: `avatars` 0, `chat_attachments` 8, `project_files` 58, `teams_media` 15. Preserve those buckets and objects during this rollout.
- Current Realtime baseline supplied for this phase: `messages`, `tasks`. P0-C6 adds missing `notifications`, `projects`, and `timeline_steps`.
- `supabase/.temp/**`: zero tracked files; ignored by `/supabase/.temp/`; left intact locally and excluded.
- `.security-staging/**`: ignored; snapshot and fidelity migration excluded.
- `.env.local` and `.env.production.diagnostic.local` are ignored and excluded. Their contents were not read or scanned.
- Secret scan of changed/untracked candidate files found no credential-bearing DB URL, JWT, signed URL token, password, or high-entropy provider key. It found one synthetic `SUPABASE_SECRET_KEY` placeholder in `tests/admin-endpoints-security.test.mjs`; this is test data, not a credential.
- No local Docker secret file is included in the allowlist. Local Docker state remains outside the release.
- `git diff --check`: PASS. Only the explicit allowlist above is staged; no broad directory staging was used.
- The current status has 113 changed/untracked entries: 108 paths in the explicit staged allowlist and five excluded/untracked manual-review or historical files. Every other path remains excluded pending manual review.
