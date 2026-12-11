-- SELECT-only snapshot of the code/database compatibility contract.
-- Expected project: dgbubqnzzttdkmlnifsa / SUSANOO. Verify the dashboard project first.
-- No personal records, messages, payment records, credentials or object names.
-- Fingerprints are structural drift checks, NOT proof of endpoint identity.

-- Q01: exact catalog drift fingerprints used by the review candidate.
SELECT c.relname AS object_name, md5(jsonb_build_object(
'owner',pg_get_userbyid(c.relowner),'kind',c.relkind,'rls',c.relrowsecurity,'force_rls',c.relforcerowsecurity,'acl',c.relacl::text,
'columns',(SELECT jsonb_agg(jsonb_build_array(a.attname,format_type(a.atttypid,a.atttypmod),a.attnotnull,pg_get_expr(d.adbin,d.adrelid,true),a.attacl::text) ORDER BY a.attnum) FROM pg_attribute a LEFT JOIN pg_attrdef d ON d.adrelid=a.attrelid AND d.adnum=a.attnum WHERE a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped),
'constraints',(SELECT jsonb_agg(jsonb_build_array(k.conname,pg_get_constraintdef(k.oid,true),k.convalidated,k.condeferrable,k.condeferred) ORDER BY k.conname) FROM pg_constraint k WHERE k.conrelid=c.oid),
'policies',(SELECT jsonb_agg(jsonb_build_array(p.polname,p.polcmd,p.polpermissive,p.polroles::regrole[],pg_get_expr(p.polqual,p.polrelid,true),pg_get_expr(p.polwithcheck,p.polrelid,true)) ORDER BY p.polname) FROM pg_policy p WHERE p.polrelid=c.oid),
'triggers',(SELECT jsonb_agg(jsonb_build_array(t.tgname,t.tgenabled,pg_get_triggerdef(t.oid,true)) ORDER BY t.tgname) FROM pg_trigger t WHERE t.tgrelid=c.oid AND NOT t.tgisinternal)
)::text) AS contract_fingerprint
FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE n.nspname='public' AND c.relname IN ('profiles','projects','tasks','timeline_steps','marketplace_templates','cart_items','marketplace_purchases','reviews')
ORDER BY c.relname;

-- Q02: expected code dependencies; absent objects must not be assumed installed.
SELECT expected.name, to_regclass('public.'||expected.name) IS NOT NULL AS installed
FROM (VALUES ('client_interests'),('chat_memberships'),('message_attachments'),
 ('p0c83_attachment_upload_reservations'),('p0c83_attachment_orphan_cleanup'),
 ('p0c85_project_previews'),('marketplace_seller_authorizations'),
 ('commerce_products'),('commerce_purchases'),('commerce_fulfillments')) expected(name);

-- Q03: RPCs expected by local code and the compatible legacy leave RPC.
SELECT expected.name, p.oid IS NOT NULL AS installed,
 pg_get_function_identity_arguments(p.oid) AS actual_arguments,
 pg_get_function_result(p.oid) AS actual_result
FROM (VALUES ('reserve_chat_attachment'),('delete_chat_with_messages'),('leave_chat'),
 ('p0c11_leave_chat'),('is_marketplace_seller_authorized'),('p0c84_claim_attachment_cleanup')) expected(name)
LEFT JOIN pg_namespace n ON n.nspname='public'
LEFT JOIN pg_proc p ON p.pronamespace=n.oid AND p.proname=expected.name;

-- Q04: RLS and effective table privileges. RLS does not govern TRUNCATE.
SELECT c.relname,c.relrowsecurity,r.rolname,
 has_table_privilege(r.oid,c.oid,'SELECT') AS table_select,
 has_table_privilege(r.oid,c.oid,'INSERT') AS table_insert,
 has_table_privilege(r.oid,c.oid,'UPDATE') AS table_update,
 has_table_privilege(r.oid,c.oid,'DELETE') AS table_delete,
 has_table_privilege(r.oid,c.oid,'TRUNCATE') AS truncate_allowed
FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace CROSS JOIN pg_roles r
WHERE n.nspname='public' AND c.relkind='r' AND r.rolname IN ('anon','authenticated','service_role')
ORDER BY c.relname,r.rolname;

-- Q05: explicit column ACLs; table-level checks alone are insufficient.
SELECT c.relname,a.attname,a.attacl FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid
 JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE n.nspname='public' AND a.attnum>0 AND NOT a.attisdropped AND a.attacl IS NOT NULL
ORDER BY c.relname,a.attnum;

-- Q06: policies including restrictive Storage containment guards.
SELECT schemaname,tablename,policyname,permissive,roles,cmd,qual,with_check
FROM pg_policies WHERE schemaname IN ('public','storage') ORDER BY schemaname,tablename,policyname;

-- Q07: Storage configuration and counts ONLY (no paths/names/contents).
SELECT b.id,b.public,b.file_size_limit,b.allowed_mime_types,
 (SELECT count(*) FROM storage.objects o WHERE o.bucket_id=b.id) AS object_count
FROM storage.buckets b ORDER BY b.id;

-- Q08: assignment and legacy membership blockers as aggregates ONLY.
SELECT count(*) AS projects,count(*) FILTER(WHERE developer_id IS NULL) AS without_developer,
 count(*) FILTER(WHERE show_in_gallery IS TRUE) AS public_gallery FROM public.projects;
SELECT type,count(*) AS chats,count(*) FILTER(WHERE cardinality(participants)>0) AS with_participants,
 count(*) FILTER(WHERE user_id IS NULL) AS without_owner FROM public.chats GROUP BY type ORDER BY type;

-- Q09: Realtime; absence here is not an absent relation.
SELECT pubname,schemaname,tablename,attnames,rowfilter FROM pg_publication_tables
WHERE schemaname='public' ORDER BY pubname,tablename;

