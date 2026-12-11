-- Read-only catalog verification. Run after each manual SQL candidate commits.
-- Returns schema metadata only; it does not read application rows or write data.

-- Global guard: after the functional candidate, this result must be empty.
-- It intentionally checks every public base/partitioned table, not just the
-- known release tables, so newly discovered exposed tables are visible too.
SELECT n.nspname AS schema_name,
       c.relname AS table_name,
       c.relkind,
       c.relrowsecurity AS rls_enabled,
       c.relforcerowsecurity AS force_rls
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND c.relkind IN ('r', 'p')
  AND NOT c.relrowsecurity
ORDER BY c.relname;

SELECT n.nspname AS schema_name,
       c.relname AS relation_name,
       c.relkind,
       c.relrowsecurity AS rls_enabled,
       c.relforcerowsecurity AS force_rls,
       pg_get_userbyid(c.relowner) AS owner
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND c.relname IN (
    'cart_items','chats','marketplace_purchases','marketplace_templates',
    'tasks','timeline_steps','messages','marketplace_seller_authorizations',
    'marketplace_seller_requests','message_attachments',
    'chat_attachment_upload_events','p0c83_attachment_upload_reservations',
    'p0c83_attachment_orphan_cleanup','p0c85_project_previews','client_interests'
  )
ORDER BY c.relname;

SELECT schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
FROM pg_policies
WHERE schemaname = 'public'
  AND tablename IN (
    'cart_items','chats','marketplace_purchases','marketplace_templates',
    'tasks','timeline_steps','messages','marketplace_seller_authorizations',
    'marketplace_seller_requests','message_attachments',
    'chat_attachment_upload_events','p0c83_attachment_upload_reservations',
    'p0c83_attachment_orphan_cleanup','p0c85_project_previews','client_interests'
  )
ORDER BY tablename, policyname;

SELECT p.proname,
       pg_get_function_identity_arguments(p.oid) AS function_args,
       p.prosecdef AS security_definer,
       p.proconfig AS function_settings,
       has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_can_execute,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated_can_execute
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname IN (
    'is_susanoo_admin','ensure_own_chat','leave_chat','p0c11_leave_chat',
    'is_marketplace_seller_authorized','request_marketplace_seller_access',
    'review_marketplace_seller_request','reserve_chat_attachment',
    'p0c84_claim_attachment_cleanup'
  )
ORDER BY p.proname, function_args;

-- Attachment metadata: client reads only; all writes stay server-side.
SELECT
  has_table_privilege('anon','public.message_attachments','SELECT') AS anon_select,
  has_table_privilege('authenticated','public.message_attachments','SELECT') AS authenticated_select,
  has_table_privilege('authenticated','public.message_attachments','INSERT') AS authenticated_insert,
  has_table_privilege('authenticated','public.message_attachments','DELETE') AS authenticated_delete,
  has_table_privilege('service_role','public.message_attachments','SELECT') AS service_role_select,
  has_table_privilege('service_role','public.message_attachments','INSERT') AS service_role_insert,
  has_table_privilege('service_role','public.message_attachments','DELETE') AS service_role_delete;

-- Internal tables must stay unavailable to browser roles; service_role is the
-- only application path for these queues and authorization records.
SELECT c.relname AS table_name,
       c.relrowsecurity AS rls_enabled,
       has_table_privilege('anon',c.oid,'SELECT') AS anon_select,
       has_table_privilege('anon',c.oid,'INSERT') AS anon_insert,
       has_table_privilege('authenticated',c.oid,'SELECT') AS authenticated_select,
       has_table_privilege('authenticated',c.oid,'INSERT') AS authenticated_insert,
       has_table_privilege('authenticated',c.oid,'UPDATE') AS authenticated_update,
       has_table_privilege('authenticated',c.oid,'DELETE') AS authenticated_delete,
       has_table_privilege('service_role',c.oid,'SELECT') AS service_role_select,
       has_table_privilege('service_role',c.oid,'INSERT') AS service_role_insert,
       has_table_privilege('service_role',c.oid,'UPDATE') AS service_role_update,
       has_table_privilege('service_role',c.oid,'DELETE') AS service_role_delete
FROM pg_class c
JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE n.nspname='public'
  AND c.relname IN (
    'chat_attachment_upload_events','marketplace_seller_authorizations',
    'p0c83_attachment_orphan_cleanup','p0c83_attachment_upload_reservations',
    'p0c85_project_previews','tasks','timeline_steps'
  )
ORDER BY c.relname;

SELECT id, public, file_size_limit, allowed_mime_types
FROM storage.buckets
ORDER BY id;
