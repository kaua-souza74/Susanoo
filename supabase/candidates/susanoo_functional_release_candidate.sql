-- HISTORICAL FUNCTIONAL RELEASE CANDIDATE. PARTIALLY APPLIED BY THE USER ON
-- 2026-12-04. DO NOT REPLAY THIS FILE AGAINST THE CURRENT PRODUCTION DATABASE.
-- The live catalog and continuation status are recorded in
-- supabase/candidates/rls_manual_rollout_20261204/README.md.
-- Review remaining legacy object ownership and authorize the exact destination
-- in the external executor before execution. Never select a target automatically.
-- REVIEW CANDIDATE, NOT RELEASE APPROVED. Originally prepared against the SELECT-only
-- catalog of project dgbubqnzzttdkmlnifsa (SUSANOO), first captured 2026-11-20
-- and rechecked 2026-12-04, PostgreSQL 17.11. The profiles fingerprint below
-- includes the known additive profiles.banner_url recovery column. No remote
-- writes were executed by the assistant while preparing this file; the user
-- later executed the candidate manually and the live state is now partial.
-- Required executor step: verify the project ref/endpoint independently BEFORE
-- sending SQL; database name 'postgres' alone does not identify a Supabase project.
-- The verified executor must set susanoo.compatibility.approved_database to
-- the exact approved database for this invocation. With no executor approval,
-- this file fails closed. This setting is not proof of endpoint identity.
-- Publish and verify the compatible admin APIs before the work-items cutover.
-- Extensions below protect chat/message access, add private attachment RPCs,
-- and configure the reviewed Storage namespaces. Unknown legacy counterparties,
-- project developer assignments, commercial prices and Vercel artifacts are
-- never inferred or migrated automatically. Validate their application flows
-- separately; a successful SQL COMMIT is not end-to-end product approval.
-- The SQL Editor execution returned an error after changes persisted. Do not
-- assume rollback after an error; audit current state before any continuation.

BEGIN;
-- Manual Supabase SQL Editor gate: only after verifying the dashboard project
-- ref is dgbubqnzzttdkmlnifsa and current_database() is 'postgres', add/run:
-- SET LOCAL susanoo.compatibility.approved_database = 'postgres';
-- Keep this setting inside this transaction; it is not stored after COMMIT.
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

DO $execution_target$
BEGIN
  IF current_user <> 'postgres'
     OR current_setting('susanoo.compatibility.approved_database',true) IS DISTINCT FROM current_database() THEN
    RAISE EXCEPTION 'Compatibility target: verified executor approval for this exact database is required';
  END IF;
END
$execution_target$;

-- Additional literal state checks for this functional cutover. No row is rewritten.
DO $functional_preflight$
DECLARE v_row record; v_expected text; v_count integer := 0; v_name text;
BEGIN
  FOR v_row IN SELECT c.relname AS object_name, md5(jsonb_build_object(
'owner',pg_get_userbyid(c.relowner),'kind',c.relkind,'rls',c.relrowsecurity,'force_rls',c.relforcerowsecurity,'acl',c.relacl::text,
'columns',(SELECT jsonb_agg(jsonb_build_array(a.attname,format_type(a.atttypid,a.atttypmod),a.attnotnull,pg_get_expr(d.adbin,d.adrelid,true),a.attacl::text) ORDER BY a.attnum) FROM pg_attribute a LEFT JOIN pg_attrdef d ON d.adrelid=a.attrelid AND d.adnum=a.attnum WHERE a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped),
'constraints',(SELECT jsonb_agg(jsonb_build_array(k.conname,pg_get_constraintdef(k.oid,true),k.convalidated,k.condeferrable,k.condeferred) ORDER BY k.conname) FROM pg_constraint k WHERE k.conrelid=c.oid),
'policies',(SELECT jsonb_agg(jsonb_build_array(p.polname,p.polcmd,p.polpermissive,p.polroles::regrole[],pg_get_expr(p.polqual,p.polrelid,true),pg_get_expr(p.polwithcheck,p.polrelid,true)) ORDER BY p.polname) FROM pg_policy p WHERE p.polrelid=c.oid),
'triggers',(SELECT jsonb_agg(jsonb_build_array(t.tgname,t.tgenabled,pg_get_triggerdef(t.oid,true)) ORDER BY t.tgname) FROM pg_trigger t WHERE t.tgrelid=c.oid AND NOT t.tgisinternal)
)::text) AS contract_fingerprint
FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE n.nspname='public' AND c.relname IN ('likes','notifications','chats','messages','custom_site_requests') ORDER BY c.relname LOOP
    v_count := v_count + 1;
    SELECT fingerprint INTO v_expected FROM (VALUES ('chats','2ec585d44e9661f57ccf05cce1e16c4f'),
      ('custom_site_requests','f52508a20bd9a689be0d77f417e9e6a0'),
      ('likes','a5be6b0af7bb97be8db8db2235c657bb'),
      ('messages','e330b5bfce1bfa3b80a9041d65399116'),
      ('notifications','62db253460f5629d8da08fc2879d3811')) AS approved(name,fingerprint) WHERE name=v_row.object_name;
    IF v_row.contract_fingerprint IS DISTINCT FROM v_expected THEN
      RAISE EXCEPTION 'Functional preflight: catalog drift on %; stop and compare SELECT-only evidence',v_row.object_name;
    END IF;
  END LOOP;
  IF v_count<>5 THEN RAISE EXCEPTION 'Functional preflight: required relation missing'; END IF;
  IF (SELECT md5(jsonb_agg(jsonb_build_array(polname,polcmd,polpermissive,polroles::regrole[],pg_get_expr(polqual,polrelid,true),pg_get_expr(polwithcheck,polrelid,true)) ORDER BY polname)::text) FROM pg_policy WHERE polrelid='storage.objects'::regclass)
       IS DISTINCT FROM 'e3df6aefb03afd073c41a00cd03fccfe'
     OR (SELECT md5(jsonb_agg(jsonb_build_array(id,public,file_size_limit,allowed_mime_types) ORDER BY id)::text) FROM storage.buckets)
       IS DISTINCT FROM 'dad46065707d1c72406bd060a3b7d80a' THEN
    RAISE EXCEPTION 'Functional preflight: Storage policy/bucket configuration differs';
  END IF;
  FOREACH v_name IN ARRAY ARRAY['message_attachments','chat_attachment_upload_events','p0c83_attachment_upload_reservations','p0c83_attachment_orphan_cleanup','p0c85_project_previews'] LOOP
    IF to_regclass('public.'||v_name) IS NOT NULL THEN RAISE EXCEPTION 'Functional preflight: unexpected existing object %',v_name; END IF;
  END LOOP;
  IF to_regprocedure('public.is_susanoo_admin()') IS NOT NULL
     OR to_regprocedure('public.ensure_own_chat(text,uuid)') IS NOT NULL
     OR to_regprocedure('public.leave_chat(uuid)') IS NOT NULL
     OR to_regprocedure('public.p0c84_claim_attachment_cleanup(integer)') IS NOT NULL
     OR to_regnamespace('p0c84_private') IS NOT NULL
     OR to_regnamespace('p0c83_private') IS NOT NULL THEN
    RAISE EXCEPTION 'Functional preflight: unexpected authorization/helper contract';
  END IF;
  IF EXISTS (SELECT 1 FROM public.messages WHERE (chat_id IS NOT NULL)=(project_id IS NOT NULL)) THEN
    RAISE EXCEPTION 'Functional preflight: messages require a reviewed context repair, never automatic reassignment';
  END IF;
  IF NOT EXISTS(SELECT 1 FROM pg_publication WHERE pubname='supabase_realtime' AND pg_get_userbyid(pubowner)='postgres' AND NOT puballtables)
     OR (SELECT array_agg(tablename::text ORDER BY tablename) FROM pg_publication_tables WHERE pubname='supabase_realtime') IS DISTINCT FROM ARRAY['messages','tasks']::text[] THEN
    RAISE EXCEPTION 'Functional preflight: Realtime publication changed; review exact table membership';
  END IF;
  IF EXISTS(SELECT 1 FROM storage.objects o JOIN public.messages m
    ON position('/object/public/chat_attachments/'||o.name in m.content)>0 WHERE o.bucket_id='chat_attachments') THEN
    RAISE EXCEPTION 'Functional preflight: a legacy public chat attachment is referenced; prepare an authorized link migration first';
  END IF;
END
$functional_preflight$;

DO $exact_catalog_preflight$
DECLARE v_row record; v_expected text; v_count integer := 0;
BEGIN
  FOR v_row IN SELECT c.relname AS object_name, md5(jsonb_build_object(
'owner',pg_get_userbyid(c.relowner),'kind',c.relkind,'rls',c.relrowsecurity,'force_rls',c.relforcerowsecurity,'acl',c.relacl::text,
'columns',(SELECT jsonb_agg(jsonb_build_array(a.attname,format_type(a.atttypid,a.atttypmod),a.attnotnull,pg_get_expr(d.adbin,d.adrelid,true),a.attacl::text) ORDER BY a.attnum) FROM pg_attribute a LEFT JOIN pg_attrdef d ON d.adrelid=a.attrelid AND d.adnum=a.attnum WHERE a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped),
'constraints',(SELECT jsonb_agg(jsonb_build_array(k.conname,pg_get_constraintdef(k.oid,true),k.convalidated,k.condeferrable,k.condeferred) ORDER BY k.conname) FROM pg_constraint k WHERE k.conrelid=c.oid),
'policies',(SELECT jsonb_agg(jsonb_build_array(p.polname,p.polcmd,p.polpermissive,p.polroles::regrole[],pg_get_expr(p.polqual,p.polrelid,true),pg_get_expr(p.polwithcheck,p.polrelid,true)) ORDER BY p.polname) FROM pg_policy p WHERE p.polrelid=c.oid),
'triggers',(SELECT jsonb_agg(jsonb_build_array(t.tgname,t.tgenabled,pg_get_triggerdef(t.oid,true)) ORDER BY t.tgname) FROM pg_trigger t WHERE t.tgrelid=c.oid AND NOT t.tgisinternal)
)::text) AS contract_fingerprint
FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE n.nspname='public' AND c.relname IN ('profiles','projects','tasks','timeline_steps','marketplace_templates','cart_items','marketplace_purchases','reviews')
ORDER BY c.relname LOOP
    v_count := v_count + 1;
    SELECT expected.fingerprint INTO v_expected
    FROM (VALUES ('cart_items','e17a2bc5aad598d9293b3765d87675c4'),
      ('marketplace_purchases','f36b6ae449b5f711f07772dea7a0bfd2'),
      ('marketplace_templates','1b540b8f3a1733df9b937d22c5222be3'),
      ('profiles','bcfe45f5067c960d5682c2fbe635dbc1'),
      ('projects','f375c869f2cb0a6adc2b179a64de4cb1'),
      ('reviews','d2f2e7bb3da629706ec34246011da129'),
      ('tasks','92fd1f8a3502b6e0f444846b765fabb7'),
      ('timeline_steps','00bb33c8502bcaf665ec8cd480156fd6')) expected(name,fingerprint)
    WHERE expected.name=v_row.object_name;
    IF v_row.contract_fingerprint IS DISTINCT FROM v_expected THEN
      RAISE EXCEPTION 'Compatibility preflight: exact catalog changed for %. Re-run the SELECT-only preflight and review the difference.',v_row.object_name;
    END IF;
  END LOOP;
  IF v_count <> 8 THEN RAISE EXCEPTION 'Compatibility preflight: required relation missing'; END IF;
END
$exact_catalog_preflight$;

DO $compatibility_preflight$
DECLARE
  v_table text;
  v_privilege text;
BEGIN
  IF current_user <> 'postgres' THEN
    RAISE EXCEPTION 'Compatibility preflight: independently verified postgres target/executor required';
  END IF;
  FOREACH v_table IN ARRAY ARRAY['profiles','projects','cart_items','marketplace_purchases','reviews'] LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname='public' AND c.relname=v_table AND c.relkind='r'
        AND pg_get_userbyid(c.relowner)='postgres' AND NOT c.relforcerowsecurity
    ) THEN RAISE EXCEPTION 'Compatibility preflight: relation/owner drift on %',v_table; END IF;
    FOREACH v_privilege IN ARRAY ARRAY['SELECT','INSERT','UPDATE','DELETE'] LOOP
      IF NOT has_table_privilege('service_role',format('public.%I',v_table),v_privilege) THEN
        RAISE EXCEPTION 'Compatibility preflight: service API privilege % missing on %',v_privilege,v_table;
      END IF;
    END LOOP;
  END LOOP;
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid='public.profiles'::regclass)
     OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid='public.reviews'::regclass) THEN
    RAISE EXCEPTION 'Compatibility preflight: existing profile/review RLS differs';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_class WHERE oid IN ('public.cart_items'::regclass,'public.marketplace_purchases'::regclass) AND relrowsecurity)
     OR EXISTS (SELECT 1 FROM pg_policy WHERE polrelid IN ('public.cart_items'::regclass,'public.marketplace_purchases'::regclass)) THEN
    RAISE EXCEPTION 'Compatibility preflight: cart/purchase RLS or policies changed';
  END IF;
  IF to_regclass('public.client_interests') IS NOT NULL THEN
    RAISE EXCEPTION 'Compatibility preflight: client_interests exists; review its actual contract first';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid='public.profiles'::regclass
      AND attnum>0 AND NOT attisdropped AND attname IN
      ('phone','website','github','linkedin','store_name','segment','cnpj','city','state')) THEN
    RAISE EXCEPTION 'Compatibility preflight: proposed optional profile fields already exist';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policy WHERE polrelid='public.profiles'::regclass
      AND polname='profiles_update_own' AND polcmd='w'
      AND pg_get_expr(polqual,polrelid,true)='auth.uid() = id'
      AND pg_get_expr(polwithcheck,polrelid,true)='auth.uid() = id') THEN
    RAISE EXCEPTION 'Compatibility preflight: own-profile update policy differs';
  END IF;
END
$compatibility_preflight$;

-- The approved work-items section and existing seller-authorization candidate
-- are inserted here by local assembly. Their historical files stay unchanged.
-- BEGIN REUSED SECTIONS
-- Source: docs/security/diagnostics/work-items-http-lab-local-20261104-a1/schema/03-work-items-rls-candidate.sql
-- Original SHA-256: 0CA47BE50348DA0EF457A871D3F071837CA92971A339DB31ECC6369470D6DCAA

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

-- Derived from the preserved Phase 3 candidate. The invoking release executor
-- must verify the explicitly approved project/endpoint/database/role before
-- transmitting this file. This migration performs structural checks only.

DO $preflight$
DECLARE
  v_table text;
  v_expected_columns text[];
  v_actual_columns text[];
  v_expected_constraints text[];
  v_actual_constraints text[];
  v_policy_count integer;
  v_priv text;
  v_role text;
  v_default text;
BEGIN
  IF current_user <> 'postgres' THEN
    RAISE EXCEPTION 'P0 phase 3 work-items preflight: migration role must be postgres';
  END IF;

  FOREACH v_table IN ARRAY ARRAY['tasks','timeline_steps'] LOOP
    IF to_regclass(format('public.%I', v_table)) IS NULL THEN
      RAISE EXCEPTION 'P0 phase 3 work-items preflight: public.% missing', v_table;
    END IF;
    IF (SELECT pg_get_userbyid(c.relowner) FROM pg_class c WHERE c.oid=to_regclass(format('public.%I',v_table))) IS DISTINCT FROM 'postgres'
       OR (SELECT c.relrowsecurity OR c.relforcerowsecurity FROM pg_class c WHERE c.oid=to_regclass(format('public.%I',v_table))) THEN
      RAISE EXCEPTION 'P0 phase 3 work-items preflight: owner/RLS drift on public.%', v_table;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid=to_regclass(format('public.%I',v_table)) AND a.attnum>0 AND NOT a.attisdropped AND a.attacl IS NOT NULL) THEN
      RAISE EXCEPTION 'P0 phase 3 work-items preflight: column ACL drift on public.%', v_table;
    END IF;
  END LOOP;

  SELECT array_agg(a.attname::text ORDER BY a.attnum) INTO v_actual_columns FROM pg_attribute a WHERE a.attrelid='public.tasks'::regclass AND a.attnum>0 AND NOT a.attisdropped;
  v_expected_columns := ARRAY['id','project_id','title','description','status','created_at','assignee'];
  IF v_actual_columns IS DISTINCT FROM v_expected_columns THEN RAISE EXCEPTION 'P0 phase 3 preflight: tasks columns drift'; END IF;
  SELECT array_agg(a.attname::text||':'||format_type(a.atttypid,a.atttypmod)||':'||a.attnotnull::text ORDER BY a.attnum)
    INTO v_actual_columns FROM pg_attribute a WHERE a.attrelid='public.tasks'::regclass AND a.attnum>0 AND NOT a.attisdropped;
  v_expected_columns := ARRAY['id:uuid:true','project_id:uuid:false','title:text:true','description:text:false','status:text:false','created_at:timestamp with time zone:false','assignee:text:false'];
  IF v_actual_columns IS DISTINCT FROM v_expected_columns THEN RAISE EXCEPTION 'P0 phase 3 preflight: tasks types/nullability drift'; END IF;
  SELECT pg_get_expr(d.adbin,d.adrelid,true) INTO v_default FROM pg_attrdef d
    JOIN pg_attribute a ON a.attrelid=d.adrelid AND a.attnum=d.adnum
    WHERE d.adrelid='public.tasks'::regclass AND a.attname='id';
  IF v_default IS DISTINCT FROM 'gen_random_uuid()' THEN RAISE EXCEPTION 'P0 phase 3 preflight: tasks.id default drift'; END IF;
  SELECT pg_get_expr(d.adbin,d.adrelid,true) INTO v_default FROM pg_attrdef d
    JOIN pg_attribute a ON a.attrelid=d.adrelid AND a.attnum=d.adnum
    WHERE d.adrelid='public.tasks'::regclass AND a.attname='status';
  IF v_default IS DISTINCT FROM '''todo''::text' THEN RAISE EXCEPTION 'P0 phase 3 preflight: tasks.status default drift'; END IF;
  SELECT pg_get_expr(d.adbin,d.adrelid,true) INTO v_default FROM pg_attrdef d
    JOIN pg_attribute a ON a.attrelid=d.adrelid AND a.attnum=d.adnum
    WHERE d.adrelid='public.tasks'::regclass AND a.attname='created_at';
  IF v_default IS DISTINCT FROM 'now()' THEN RAISE EXCEPTION 'P0 phase 3 preflight: tasks.created_at default drift'; END IF;
  SELECT array_agg(a.attname::text ORDER BY a.attnum) INTO v_actual_columns FROM pg_attribute a WHERE a.attrelid='public.timeline_steps'::regclass AND a.attnum>0 AND NOT a.attisdropped;
  v_expected_columns := ARRAY['id','project_id','title','description','date','status','order_index','created_at','photo_url'];
  IF v_actual_columns IS DISTINCT FROM v_expected_columns THEN RAISE EXCEPTION 'P0 phase 3 preflight: timeline_steps columns drift'; END IF;
  SELECT array_agg(a.attname::text||':'||format_type(a.atttypid,a.atttypmod)||':'||a.attnotnull::text ORDER BY a.attnum)
    INTO v_actual_columns FROM pg_attribute a WHERE a.attrelid='public.timeline_steps'::regclass AND a.attnum>0 AND NOT a.attisdropped;
  v_expected_columns := ARRAY['id:uuid:true','project_id:uuid:false','title:text:true','description:text:false','date:text:false','status:text:false','order_index:integer:false','created_at:timestamp with time zone:false','photo_url:text:false'];
  IF v_actual_columns IS DISTINCT FROM v_expected_columns THEN RAISE EXCEPTION 'P0 phase 3 preflight: timeline_steps types/nullability drift'; END IF;
  SELECT pg_get_expr(d.adbin,d.adrelid,true) INTO v_default FROM pg_attrdef d
    JOIN pg_attribute a ON a.attrelid=d.adrelid AND a.attnum=d.adnum
    WHERE d.adrelid='public.timeline_steps'::regclass AND a.attname='id';
  IF v_default IS DISTINCT FROM 'gen_random_uuid()' THEN RAISE EXCEPTION 'P0 phase 3 preflight: timeline_steps.id default drift'; END IF;
  SELECT pg_get_expr(d.adbin,d.adrelid,true) INTO v_default FROM pg_attrdef d
    JOIN pg_attribute a ON a.attrelid=d.adrelid AND a.attnum=d.adnum
    WHERE d.adrelid='public.timeline_steps'::regclass AND a.attname='status';
  IF v_default IS DISTINCT FROM '''upcoming''::text' THEN RAISE EXCEPTION 'P0 phase 3 preflight: timeline_steps.status default drift'; END IF;
  SELECT pg_get_expr(d.adbin,d.adrelid,true) INTO v_default FROM pg_attrdef d
    JOIN pg_attribute a ON a.attrelid=d.adrelid AND a.attnum=d.adnum
    WHERE d.adrelid='public.timeline_steps'::regclass AND a.attname='order_index';
  IF v_default IS DISTINCT FROM '0' THEN RAISE EXCEPTION 'P0 phase 3 preflight: timeline_steps.order_index default drift'; END IF;
  SELECT pg_get_expr(d.adbin,d.adrelid,true) INTO v_default FROM pg_attrdef d
    JOIN pg_attribute a ON a.attrelid=d.adrelid AND a.attnum=d.adnum
    WHERE d.adrelid='public.timeline_steps'::regclass AND a.attname='created_at';
  IF v_default IS DISTINCT FROM 'now()' THEN RAISE EXCEPTION 'P0 phase 3 preflight: timeline_steps.created_at default drift'; END IF;

  SELECT array_agg(conname::text ORDER BY conname) INTO v_actual_constraints FROM pg_constraint WHERE conrelid='public.tasks'::regclass;
  v_expected_constraints := ARRAY['tasks_pkey','tasks_project_id_fkey','tasks_status_check'];
  IF v_actual_constraints IS DISTINCT FROM v_expected_constraints THEN RAISE EXCEPTION 'P0 phase 3 preflight: tasks constraints drift'; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint c WHERE c.conrelid='public.tasks'::regclass
      AND c.conname='tasks_pkey' AND c.contype='p' AND c.convalidated
      AND c.conkey=ARRAY[(SELECT attnum FROM pg_attribute WHERE attrelid='public.tasks'::regclass AND attname='id')]::smallint[]) THEN
    RAISE EXCEPTION 'P0 phase 3 preflight: tasks primary key definition differs';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint c WHERE c.conrelid='public.tasks'::regclass
      AND c.conname='tasks_project_id_fkey' AND c.contype='f' AND c.confrelid='public.projects'::regclass
      AND c.convalidated AND NOT c.condeferrable AND c.confdeltype='c'
      AND c.conkey=ARRAY[(SELECT attnum FROM pg_attribute WHERE attrelid='public.tasks'::regclass AND attname='project_id')]::smallint[]
      AND c.confkey=ARRAY[(SELECT attnum FROM pg_attribute WHERE attrelid='public.projects'::regclass AND attname='id')]::smallint[]) THEN
    RAISE EXCEPTION 'P0 phase 3 preflight: tasks.project_id relation differs from expected project cascade';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint c WHERE c.conrelid='public.tasks'::regclass
      AND c.conname='tasks_status_check' AND c.contype='c' AND c.convalidated
      -- Use non-pretty deparsing so this comparison matches the canonical
      -- pg_dump/complement DDL instead of accepting alternate formatting.
      AND regexp_replace(pg_get_constraintdef(c.oid,false),'\s','','g') =
        'CHECK((status=ANY(ARRAY[''todo''::text,''doing''::text,''review''::text,''done''::text])))') THEN
    RAISE EXCEPTION 'P0 phase 3 preflight: tasks.status constraint differs';
  END IF;
  SELECT array_agg(conname::text ORDER BY conname) INTO v_actual_constraints FROM pg_constraint WHERE conrelid='public.timeline_steps'::regclass;
  v_expected_constraints := ARRAY['timeline_steps_pkey','timeline_steps_project_id_fkey'];
  IF v_actual_constraints IS DISTINCT FROM v_expected_constraints THEN RAISE EXCEPTION 'P0 phase 3 preflight: timeline_steps constraints drift'; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint c WHERE c.conrelid='public.timeline_steps'::regclass
      AND c.conname='timeline_steps_pkey' AND c.contype='p' AND c.convalidated
      AND c.conkey=ARRAY[(SELECT attnum FROM pg_attribute WHERE attrelid='public.timeline_steps'::regclass AND attname='id')]::smallint[]) THEN
    RAISE EXCEPTION 'P0 phase 3 preflight: timeline_steps primary key definition differs';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint c WHERE c.conrelid='public.timeline_steps'::regclass
      AND c.conname='timeline_steps_project_id_fkey' AND c.contype='f' AND c.confrelid='public.projects'::regclass
      AND c.convalidated AND NOT c.condeferrable AND c.confdeltype='c'
      AND c.conkey=ARRAY[(SELECT attnum FROM pg_attribute WHERE attrelid='public.timeline_steps'::regclass AND attname='project_id')]::smallint[]
      AND c.confkey=ARRAY[(SELECT attnum FROM pg_attribute WHERE attrelid='public.projects'::regclass AND attname='id')]::smallint[]) THEN
    RAISE EXCEPTION 'P0 phase 3 preflight: timeline_steps.project_id relation differs from expected project cascade';
  END IF;

  IF (SELECT count(*) FROM pg_attribute a
      WHERE a.attrelid='public.projects'::regclass AND a.attname IN ('id','client_id','developer_id')
        AND a.attnum>0 AND NOT a.attisdropped AND format_type(a.atttypid,a.atttypmod)='uuid') <> 3 THEN
    RAISE EXCEPTION 'P0 phase 3 preflight: projects membership columns missing or have unexpected types';
  END IF;
  IF (SELECT pg_get_userbyid(relowner) FROM pg_class WHERE oid='public.projects'::regclass) IS DISTINCT FROM 'postgres'
     OR (SELECT pg_get_userbyid(relowner) FROM pg_class WHERE oid='public.profiles'::regclass) IS DISTINCT FROM 'postgres' THEN
    RAISE EXCEPTION 'P0 phase 3 preflight: projects/profiles owner differs';
  END IF;
  IF (SELECT array_agg(conname::text ORDER BY conname) FROM pg_constraint
      WHERE conrelid='public.projects'::regclass AND conname IN
        ('projects_pkey','projects_client_id_fkey','projects_developer_id_fkey'))
     IS DISTINCT FROM ARRAY['projects_client_id_fkey','projects_developer_id_fkey','projects_pkey']::text[] THEN
    RAISE EXCEPTION 'P0 phase 3 preflight: projects identity/assignment constraints missing';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint c WHERE c.conrelid='public.projects'::regclass
      AND c.conname='projects_pkey' AND c.contype='p' AND c.convalidated
      AND c.conkey=ARRAY[(SELECT attnum FROM pg_attribute WHERE attrelid='public.projects'::regclass AND attname='id')]::smallint[])
     OR NOT EXISTS (SELECT 1 FROM pg_constraint c WHERE c.conrelid='public.projects'::regclass
      AND c.conname='projects_client_id_fkey' AND c.contype='f' AND c.confrelid='public.profiles'::regclass
      AND c.convalidated AND c.confdeltype='c'
      AND c.conkey=ARRAY[(SELECT attnum FROM pg_attribute WHERE attrelid='public.projects'::regclass AND attname='client_id')]::smallint[]
      AND c.confkey=ARRAY[(SELECT attnum FROM pg_attribute WHERE attrelid='public.profiles'::regclass AND attname='id')]::smallint[])
     OR NOT EXISTS (SELECT 1 FROM pg_constraint c WHERE c.conrelid='public.projects'::regclass
      AND c.conname='projects_developer_id_fkey' AND c.contype='f' AND c.confrelid='public.profiles'::regclass
      AND c.convalidated AND c.confdeltype='a'
      AND c.conkey=ARRAY[(SELECT attnum FROM pg_attribute WHERE attrelid='public.projects'::regclass AND attname='developer_id')]::smallint[]
      AND c.confkey=ARRAY[(SELECT attnum FROM pg_attribute WHERE attrelid='public.profiles'::regclass AND attname='id')]::smallint[]) THEN
    RAISE EXCEPTION 'P0 phase 3 preflight: projects primary/assignment relation definition drift';
  END IF;
  IF NOT has_column_privilege('authenticated','public.projects','id','SELECT')
     OR NOT has_column_privilege('authenticated','public.projects','client_id','SELECT')
     OR NOT has_column_privilege('authenticated','public.projects','developer_id','SELECT') THEN
    RAISE EXCEPTION 'P0 phase 3 preflight: authenticated lacks required project membership-column SELECT';
  END IF;
  IF NOT (SELECT relrowsecurity AND NOT relforcerowsecurity FROM pg_class WHERE oid='public.projects'::regclass)
     OR NOT EXISTS (
       SELECT 1 FROM pg_policy p
       WHERE p.polrelid='public.projects'::regclass AND p.polname='projects_select_policy'
         AND p.polcmd='r' AND p.polqual IS NOT NULL
         AND (0=ANY(p.polroles) OR (SELECT oid FROM pg_roles WHERE rolname='authenticated')=ANY(p.polroles))
         AND pg_get_expr(p.polqual,p.polrelid,true) LIKE '%client_id%'
         AND pg_get_expr(p.polqual,p.polrelid,true) LIKE '%developer_id%'
     ) THEN
    RAISE EXCEPTION 'P0 phase 3 preflight: projects SELECT RLS does not include client and assigned developer';
  END IF;
  IF NOT has_schema_privilege('service_role','public','USAGE') THEN
    RAISE EXCEPTION 'P0 phase 3 preflight: service_role lacks public schema USAGE';
  END IF;
  FOREACH v_table IN ARRAY ARRAY['tasks','timeline_steps'] LOOP
    FOREACH v_priv IN ARRAY ARRAY['SELECT','INSERT','UPDATE','DELETE'] LOOP
      IF NOT has_table_privilege('service_role',format('public.%I',v_table),v_priv) THEN
        RAISE EXCEPTION 'P0 phase 3 preflight: service_role lacks required API privilege (% on public.%)',v_priv,v_table;
      END IF;
    END LOOP;
  END LOOP;
  IF NOT has_table_privilege('service_role','public.projects','SELECT')
     OR NOT has_table_privilege('service_role','public.profiles','SELECT') THEN
    RAISE EXCEPTION 'P0 phase 3 preflight: service_role lacks project/profile read privileges used by admin APIs';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_trigger
      WHERE tgrelid IN ('public.tasks'::regclass,'public.timeline_steps'::regclass) AND NOT tgisinternal) THEN
    RAISE EXCEPTION 'P0 phase 3 preflight: unexpected application trigger on work-item tables';
  END IF;

  SELECT count(*) INTO v_policy_count FROM pg_policy WHERE polrelid='public.tasks'::regclass;
  IF v_policy_count <> 1 OR NOT EXISTS (
    SELECT 1 FROM pg_policy p WHERE p.polrelid='public.tasks'::regclass AND p.polname='Permitir full access para autenticados'
      AND p.polcmd='*' AND pg_get_expr(p.polqual,p.polrelid,true)='true'
      AND p.polroles=ARRAY[(SELECT oid FROM pg_roles WHERE rolname='authenticated')]::oid[]
  ) THEN RAISE EXCEPTION 'P0 phase 3 preflight: tasks policy drift'; END IF;
  IF EXISTS (SELECT 1 FROM pg_policy WHERE polrelid='public.timeline_steps'::regclass) THEN RAISE EXCEPTION 'P0 phase 3 preflight: timeline_steps policy drift'; END IF;

  FOREACH v_table IN ARRAY ARRAY['tasks','timeline_steps'] LOOP
    FOREACH v_role IN ARRAY ARRAY['anon','authenticated'] LOOP
      FOREACH v_priv IN ARRAY ARRAY['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER'] LOOP
        IF NOT has_table_privilege(v_role,format('public.%I',v_table),v_priv) THEN
          RAISE EXCEPTION 'P0 phase 3 preflight: expected baseline client grant missing (% on public.% to %)',v_priv,v_table,v_role;
        END IF;
      END LOOP;
    END LOOP;
  END LOOP;
  IF EXISTS (
    SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    CROSS JOIN LATERAL aclexplode(coalesce(c.relacl,acldefault('r',c.relowner))) x
    WHERE n.nspname='public' AND c.relname IN ('tasks','timeline_steps') AND x.grantee=0
  ) THEN RAISE EXCEPTION 'P0 phase 3 work-items preflight: unexpected PUBLIC table ACL'; END IF;
END
$preflight$;

CREATE TEMP TABLE p0p3_work_acl_snapshot ON COMMIT DROP AS
SELECT c.oid AS relid, x.grantee, x.grantor, x.privilege_type, x.is_grantable
FROM pg_class c
JOIN pg_namespace n ON n.oid=c.relnamespace
CROSS JOIN LATERAL aclexplode(coalesce(c.relacl,acldefault('r',c.relowner))) x
WHERE n.nspname='public' AND c.relname IN ('tasks','timeline_steps')
  AND x.grantee IN (SELECT oid FROM pg_roles WHERE rolname IN ('postgres','service_role'));

DROP POLICY "Permitir full access para autenticados" ON public.tasks;
REVOKE ALL PRIVILEGES ON TABLE public.tasks, public.timeline_steps FROM PUBLIC, anon, authenticated;
ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.timeline_steps ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON TABLE public.tasks, public.timeline_steps TO authenticated;

CREATE POLICY p0p3_tasks_read_project_member ON public.tasks
  FOR SELECT TO authenticated
  USING (project_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.projects p WHERE p.id=tasks.project_id
      AND (p.client_id=(SELECT auth.uid()) OR p.developer_id=(SELECT auth.uid()))
  ));
CREATE POLICY p0p3_timeline_read_project_member ON public.timeline_steps
  FOR SELECT TO authenticated
  USING (project_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.projects p WHERE p.id=timeline_steps.project_id
      AND (p.client_id=(SELECT auth.uid()) OR p.developer_id=(SELECT auth.uid()))
  ));

DO $postcheck$
DECLARE
  v_table text;
  v_priv text;
  v_role text;
BEGIN
  FOREACH v_table IN ARRAY ARRAY['tasks','timeline_steps'] LOOP
    IF NOT (SELECT relrowsecurity AND NOT relforcerowsecurity FROM pg_class WHERE oid=to_regclass(format('public.%I',v_table))) THEN
      RAISE EXCEPTION 'P0 phase 3 post-check: RLS state drift on public.%',v_table;
    END IF;
    IF (SELECT array_agg(polname::text ORDER BY polname) FROM pg_policy WHERE polrelid=to_regclass(format('public.%I',v_table))) IS DISTINCT FROM ARRAY[CASE v_table WHEN 'tasks' THEN 'p0p3_tasks_read_project_member' ELSE 'p0p3_timeline_read_project_member' END]::text[] THEN
      RAISE EXCEPTION 'P0 phase 3 post-check: exact policy set differs on public.%',v_table;
    END IF;
    FOREACH v_role IN ARRAY ARRAY['anon','authenticated'] LOOP
      FOREACH v_priv IN ARRAY ARRAY['INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER'] LOOP
        IF has_table_privilege(v_role,format('public.%I',v_table),v_priv) THEN
          RAISE EXCEPTION 'P0 phase 3 post-check: forbidden table privilege remains (% on public.% to %)',v_priv,v_table,v_role;
        END IF;
      END LOOP;
    END LOOP;
    IF has_table_privilege('anon',format('public.%I',v_table),'SELECT') THEN RAISE EXCEPTION 'P0 phase 3 post-check: anon SELECT remains on public.%',v_table; END IF;
    IF NOT has_table_privilege('authenticated',format('public.%I',v_table),'SELECT') THEN RAISE EXCEPTION 'P0 phase 3 post-check: authenticated SELECT missing on public.%',v_table; END IF;
  END LOOP;
  IF NOT EXISTS (SELECT 1 FROM pg_policy p WHERE p.polrelid='public.tasks'::regclass
      AND p.polname='p0p3_tasks_read_project_member' AND p.polcmd='r'
      AND p.polroles=ARRAY[(SELECT oid FROM pg_roles WHERE rolname='authenticated')]::oid[]
      AND pg_get_expr(p.polqual,p.polrelid,true) LIKE '%client_id%'
      AND pg_get_expr(p.polqual,p.polrelid,true) LIKE '%developer_id%'
      AND pg_get_expr(p.polqual,p.polrelid,true) LIKE '%auth.uid%')
     OR NOT EXISTS (SELECT 1 FROM pg_policy p WHERE p.polrelid='public.timeline_steps'::regclass
      AND p.polname='p0p3_timeline_read_project_member' AND p.polcmd='r'
      AND p.polroles=ARRAY[(SELECT oid FROM pg_roles WHERE rolname='authenticated')]::oid[]
      AND pg_get_expr(p.polqual,p.polrelid,true) LIKE '%client_id%'
      AND pg_get_expr(p.polqual,p.polrelid,true) LIKE '%developer_id%'
      AND pg_get_expr(p.polqual,p.polrelid,true) LIKE '%auth.uid%') THEN
    RAISE EXCEPTION 'P0 phase 3 post-check: member-only policy predicates differ';
  END IF;
  IF EXISTS (
    SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    CROSS JOIN LATERAL aclexplode(coalesce(c.relacl,acldefault('r',c.relowner))) x
    WHERE n.nspname='public' AND c.relname IN ('tasks','timeline_steps') AND x.grantee=0
  ) THEN RAISE EXCEPTION 'P0 phase 3 post-check: PUBLIC table ACL remains'; END IF;
  IF EXISTS (
    SELECT 1 FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid
    JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public' AND c.relname IN ('tasks','timeline_steps')
      AND a.attnum>0 AND NOT a.attisdropped AND a.attacl IS NOT NULL
  ) THEN RAISE EXCEPTION 'P0 phase 3 post-check: unexpected column ACL remains'; END IF;
  IF EXISTS (
    (SELECT relid,grantee,grantor,privilege_type,is_grantable FROM p0p3_work_acl_snapshot)
    EXCEPT
    (SELECT c.oid,x.grantee,x.grantor,x.privilege_type,x.is_grantable FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace CROSS JOIN LATERAL aclexplode(coalesce(c.relacl,acldefault('r',c.relowner))) x WHERE n.nspname='public' AND c.relname IN ('tasks','timeline_steps') AND x.grantee IN (SELECT oid FROM pg_roles WHERE rolname IN ('postgres','service_role')))
  ) OR EXISTS (
    (SELECT c.oid,x.grantee,x.grantor,x.privilege_type,x.is_grantable FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace CROSS JOIN LATERAL aclexplode(coalesce(c.relacl,acldefault('r',c.relowner))) x WHERE n.nspname='public' AND c.relname IN ('tasks','timeline_steps') AND x.grantee IN (SELECT oid FROM pg_roles WHERE rolname IN ('postgres','service_role')))
    EXCEPT
    (SELECT relid,grantee,grantor,privilege_type,is_grantable FROM p0p3_work_acl_snapshot)
  ) THEN RAISE EXCEPTION 'P0 phase 3 post-check: postgres/service_role ACL changed'; END IF;
END
$postcheck$;


-- Source: supabase/candidates/marketplace_templates_rls_candidate.sql
-- Original SHA-256: 26CB032EC5CF02CBA141CEC0268B677F520274F353B57042964021B2583D8F49
-- Candidate only. Do not place in the executable migrations directory until
-- the catalog preflight and disposable PostgreSQL suite have passed.
-- This transaction protects against partial privilege or policy changes.


do $preflight$
declare
  v_table_oid oid := to_regclass('public.marketplace_templates');
  v_owner name;
  v_status_attnum smallint;
  v_dev_attnum smallint;
  v_auth_id_attnum smallint;
  v_zip_guard text;
begin
  if v_table_oid is null then
    raise exception 'Marketplace RLS preflight: public.marketplace_templates is missing';
  end if;
  if to_regclass('public.marketplace_seller_authorizations') is not null then
    raise exception 'Marketplace RLS preflight: seller authorization table already exists; review drift';
  end if;

  select r.rolname
    into v_owner
  from pg_class c
  join pg_roles r on r.oid = c.relowner
  where c.oid = v_table_oid and c.relkind = 'r';

  if v_owner is null then
    raise exception 'Marketplace RLS preflight: marketplace_templates is not an ordinary table';
  end if;
  if current_user <> v_owner and not pg_has_role(current_user, v_owner, 'USAGE') then
    raise exception 'Marketplace RLS preflight: executor cannot administer marketplace_templates owner %', v_owner;
  end if;

  if exists (select 1 from pg_class where oid = v_table_oid and relrowsecurity) then
    raise exception 'Marketplace RLS preflight: RLS is already enabled; review drift before applying';
  end if;
  if exists (
    select 1 from pg_policy where polrelid = v_table_oid
  ) then
    raise exception 'Marketplace RLS preflight: unexpected existing policies; review before applying';
  end if;

  if to_regclass('auth.users') is null or to_regclass('public.profiles') is null then
    raise exception 'Marketplace RLS preflight: auth.users or public.profiles is missing';
  end if;
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'profiles'
      and column_name = 'role'
  ) then
    raise exception 'Marketplace RLS preflight: profiles.role is missing';
  end if;
  if not has_column_privilege('authenticated', 'public.profiles', 'id', 'SELECT')
     or not has_column_privilege('authenticated', 'public.profiles', 'role', 'SELECT')
     or has_column_privilege('authenticated', 'public.profiles', 'role', 'UPDATE') then
    raise exception 'Marketplace RLS preflight: authenticated profile-role read/immutability contract differs';
  end if;

  select attnum into v_status_attnum
  from pg_attribute
  where attrelid = v_table_oid and attname = 'status' and attnum > 0 and not attisdropped;
  select attnum into v_dev_attnum
  from pg_attribute
  where attrelid = v_table_oid and attname = 'dev_id' and attnum > 0 and not attisdropped;
  select attnum into v_auth_id_attnum
  from pg_attribute
  where attrelid = 'auth.users'::regclass and attname = 'id' and attnum > 0 and not attisdropped;

  if v_status_attnum is null or v_dev_attnum is null or v_auth_id_attnum is null then
    raise exception 'Marketplace RLS preflight: required status/dev_id/auth.users.id columns are missing';
  end if;

  if not exists (
    select 1 from pg_attrdef d
    where d.adrelid = v_table_oid
      and d.adnum = v_status_attnum
      and pg_get_expr(d.adbin, d.adrelid) ilike '%pending%'
  ) then
    raise exception 'Marketplace RLS preflight: status must default to pending';
  end if;

  if not exists (
    select 1
    from pg_constraint fk
    where fk.conrelid = v_table_oid
      and fk.contype = 'f'
      and fk.convalidated
      and fk.confrelid = 'auth.users'::regclass
      and fk.conkey = array[v_dev_attnum]::smallint[]
      and fk.confkey = array[v_auth_id_attnum]::smallint[]
  ) then
    raise exception 'Marketplace RLS preflight: validated dev_id -> auth.users(id) foreign key is missing';
  end if;

  select pg_get_constraintdef(oid, true) into v_zip_guard
  from pg_constraint
  where conrelid = v_table_oid
    and conname = 'p0c11_no_legacy_marketplace_zip'
    and contype = 'c'
    and not convalidated;
  if v_zip_guard is distinct from
    'CHECK (delivery_type <> ''zip''::text OR zip_url IS NULL OR zip_url !~* ''(^|/)marketplace_zips/''::text AND zip_url !~* ''/storage/v1/object/public/project_files/''::text AND zip_url !~* ''/object/public/project_files/''::text) NOT VALID' then
    raise exception 'Marketplace RLS preflight: expected unvalidated legacy ZIP guard is missing or changed';
  end if;

  if not exists (select 1 from pg_roles where rolname = 'anon')
     or not exists (select 1 from pg_roles where rolname = 'authenticated')
     or not exists (select 1 from pg_roles where rolname = 'service_role') then
    raise exception 'Marketplace RLS preflight: required Supabase roles are missing';
  end if;
end;
$preflight$;

create table public.marketplace_seller_authorizations (
  user_id uuid primary key references auth.users(id) on delete cascade,
  active boolean not null default true,
  granted_by uuid not null references auth.users(id) on delete restrict,
  granted_at timestamp with time zone not null default now(),
  updated_by uuid not null references auth.users(id) on delete restrict,
  updated_at timestamp with time zone not null default now()
);
alter table public.marketplace_seller_authorizations owner to postgres;
alter table public.marketplace_seller_authorizations enable row level security;
revoke all privileges on table public.marketplace_seller_authorizations from public, anon, authenticated;
grant select on table public.marketplace_seller_authorizations to service_role;
grant insert (user_id, active, granted_by, granted_at, updated_by, updated_at)
  on table public.marketplace_seller_authorizations to service_role;
grant update (active, granted_by, granted_at, updated_by, updated_at)
  on table public.marketplace_seller_authorizations to service_role;

create function public.is_marketplace_seller_authorized()
returns boolean
language sql
stable
security definer
set search_path = ''
as $seller_auth$
  select exists (
    select 1
    from public.marketplace_seller_authorizations seller_grant
    where seller_grant.user_id = (select auth.uid())
      and seller_grant.active
  );
$seller_auth$;
alter function public.is_marketplace_seller_authorized() owner to postgres;
revoke all privileges on function public.is_marketplace_seller_authorized() from public, anon, authenticated;
grant execute on function public.is_marketplace_seller_authorized() to authenticated;

alter table public.marketplace_templates enable row level security;

-- Remove both table-level and column-level access. Column ACLs are separate
-- PostgreSQL grants and must be revoked explicitly before granting the allowlist.
revoke all privileges on table public.marketplace_templates from public, anon, authenticated;

do $revoke_columns$
declare
  v_column record;
  v_privilege text;
begin
  for v_column in
    select attname
    from pg_attribute
    where attrelid = 'public.marketplace_templates'::regclass
      and attnum > 0 and not attisdropped
  loop
    foreach v_privilege in array array['SELECT', 'INSERT', 'UPDATE', 'REFERENCES'] loop
      execute format(
        'revoke %s (%I) on table public.marketplace_templates from public, anon, authenticated',
        v_privilege, v_column.attname
      );
    end loop;
  end loop;
end;
$revoke_columns$;

-- Public catalog consumers receive only fields read by the current catalog UI.
-- github_url and zip_url remain private delivery data.
grant select (
  id, dev_id, name, description, category, demo_url, delivery_type,
  price, tags, cover_images, status, created_at, updated_at
) on table public.marketplace_templates to anon, authenticated;

-- The current submit form inserts these columns and deliberately omits status,
-- which must remain the database default 'pending'.
grant insert (
  dev_id, name, description, category, demo_url, delivery_type,
  github_url, zip_url, price, tags, cover_images
) on table public.marketplace_templates to authenticated;

-- The authenticated server API uses the service role for its admin queue and
-- conditional status update. No client role receives UPDATE or DELETE.
grant select (
  id, dev_id, name, description, category, demo_url, delivery_type, price,
  created_at, status
) on table public.marketplace_templates to service_role;
grant update (status) on table public.marketplace_templates to service_role;

create policy marketplace_templates_anon_approved_read
  on public.marketplace_templates for select to anon
  using (status = 'approved');

create policy marketplace_templates_authenticated_catalog_and_owner_read
  on public.marketplace_templates for select to authenticated
  using (
    status = 'approved'
    or (
      dev_id = (select auth.uid())
      and (select public.is_marketplace_seller_authorized())
      and exists (
        select 1 from public.profiles p
        where p.id = (select auth.uid()) and p.role = 'developer'
      )
    )
  );

create policy marketplace_templates_developer_pending_insert
  on public.marketplace_templates for insert to authenticated
  with check (
    dev_id = (select auth.uid())
    and status = 'pending'
    and (select public.is_marketplace_seller_authorized())
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.role = 'developer'
    )
    and (
      delivery_type <> 'zip'
      or zip_url like ((select auth.uid())::text || '/%')
    )
  );

do $postflight$
declare
  v_column record;
  v_select_allowed boolean;
  v_insert_allowed boolean;
begin
  if has_table_privilege('anon', 'public.marketplace_templates', 'TRUNCATE')
     or has_table_privilege('anon', 'public.marketplace_templates', 'TRIGGER')
     or has_table_privilege('anon', 'public.marketplace_templates', 'REFERENCES')
     or has_table_privilege('authenticated', 'public.marketplace_templates', 'TRUNCATE')
     or has_table_privilege('authenticated', 'public.marketplace_templates', 'TRIGGER')
     or has_table_privilege('authenticated', 'public.marketplace_templates', 'REFERENCES') then
    raise exception 'Marketplace RLS postflight: anon/authenticated retain TRUNCATE or TRIGGER';
  end if;

  if has_table_privilege('anon', 'public.marketplace_templates', 'INSERT')
     or has_table_privilege('anon', 'public.marketplace_templates', 'SELECT')
     or has_table_privilege('anon', 'public.marketplace_templates', 'UPDATE')
     or has_table_privilege('anon', 'public.marketplace_templates', 'DELETE')
     or has_table_privilege('authenticated', 'public.marketplace_templates', 'SELECT')
     or has_table_privilege('authenticated', 'public.marketplace_templates', 'INSERT')
     or has_table_privilege('authenticated', 'public.marketplace_templates', 'UPDATE')
     or has_table_privilege('authenticated', 'public.marketplace_templates', 'DELETE') then
    raise exception 'Marketplace RLS postflight: unexpected table-level DML remains';
  end if;

  if not has_column_privilege('anon', 'public.marketplace_templates', 'name', 'SELECT')
     or has_column_privilege('anon', 'public.marketplace_templates', 'zip_url', 'SELECT')
     or has_column_privilege('anon', 'public.marketplace_templates', 'github_url', 'SELECT') then
    raise exception 'Marketplace RLS postflight: catalog SELECT allowlist is incorrect';
  end if;
  if not has_column_privilege('authenticated', 'public.marketplace_templates', 'name', 'SELECT')
     or not has_column_privilege('authenticated', 'public.marketplace_templates', 'zip_url', 'INSERT')
     or has_column_privilege('authenticated', 'public.marketplace_templates', 'status', 'INSERT')
     or has_column_privilege('authenticated', 'public.marketplace_templates', 'status', 'UPDATE')
     or has_column_privilege('authenticated', 'public.marketplace_templates', 'dev_id', 'UPDATE') then
    raise exception 'Marketplace RLS postflight: authenticated column allowlist is incorrect';
  end if;

  for v_column in
    select attname
    from pg_attribute
    where attrelid = 'public.marketplace_templates'::regclass
      and attnum > 0 and not attisdropped
  loop
    v_select_allowed := v_column.attname = any(array[
      'id','dev_id','name','description','category','demo_url','delivery_type',
      'price','tags','cover_images','status','created_at','updated_at'
    ]);
    if has_column_privilege('anon', 'public.marketplace_templates', v_column.attname, 'SELECT') <> v_select_allowed then
      raise exception 'Marketplace RLS postflight: anon SELECT differs for column %', v_column.attname;
    end if;
    if has_column_privilege('authenticated', 'public.marketplace_templates', v_column.attname, 'SELECT') <> v_select_allowed then
      raise exception 'Marketplace RLS postflight: authenticated SELECT differs for column %', v_column.attname;
    end if;

    v_insert_allowed := v_column.attname = any(array[
      'dev_id','name','description','category','demo_url','delivery_type',
      'github_url','zip_url','price','tags','cover_images'
    ]);
    if has_column_privilege('anon', 'public.marketplace_templates', v_column.attname, 'INSERT') then
      raise exception 'Marketplace RLS postflight: anon can INSERT column %', v_column.attname;
    end if;
    if has_column_privilege('authenticated', 'public.marketplace_templates', v_column.attname, 'INSERT') <> v_insert_allowed then
      raise exception 'Marketplace RLS postflight: authenticated INSERT differs for column %', v_column.attname;
    end if;
    if has_column_privilege('anon', 'public.marketplace_templates', v_column.attname, 'UPDATE')
       or has_column_privilege('authenticated', 'public.marketplace_templates', v_column.attname, 'UPDATE') then
      raise exception 'Marketplace RLS postflight: anon/authenticated can UPDATE column %', v_column.attname;
    end if;
  end loop;

  if not has_column_privilege('service_role', 'public.marketplace_templates', 'status', 'UPDATE')
     or not has_column_privilege('service_role', 'public.marketplace_templates', 'id', 'SELECT') then
    raise exception 'Marketplace RLS postflight: service_role lacks the admin API privileges';
  end if;

  if not has_table_privilege('service_role', 'public.marketplace_seller_authorizations', 'SELECT')
     or not has_column_privilege('service_role', 'public.marketplace_seller_authorizations', 'user_id', 'INSERT')
     or not has_column_privilege('service_role', 'public.marketplace_seller_authorizations', 'active', 'UPDATE')
     or has_table_privilege('authenticated', 'public.marketplace_seller_authorizations', 'SELECT')
     or has_table_privilege('authenticated', 'public.marketplace_seller_authorizations', 'INSERT')
     or has_table_privilege('authenticated', 'public.marketplace_seller_authorizations', 'UPDATE')
     or has_table_privilege('authenticated', 'public.marketplace_seller_authorizations', 'DELETE')
     or has_function_privilege('anon', 'public.is_marketplace_seller_authorized()', 'EXECUTE')
     or not has_function_privilege('authenticated', 'public.is_marketplace_seller_authorized()', 'EXECUTE') then
    raise exception 'Marketplace RLS postflight: trusted seller authorization ACL differs';
  end if;
end;
$postflight$;


-- END REUSED SECTIONS

-- Optional profile fields are already present in SettingsPage's payload.
-- They remain self-readable/self-editable; public_profiles is not broadened.
ALTER TABLE public.profiles
  ADD COLUMN phone text, ADD COLUMN website text, ADD COLUMN github text,
  ADD COLUMN linkedin text, ADD COLUMN store_name text, ADD COLUMN segment text,
  ADD COLUMN cnpj text, ADD COLUMN city text, ADD COLUMN state text;
GRANT UPDATE (phone,website,github,linkedin,store_name,segment,cnpj,city,state)
  ON public.profiles TO authenticated;

-- Reuse the existing local questionnaire contract without its historical
-- unrestricted SELECT policy. Raw names/email/notes are server-only.
CREATE TABLE public.client_interests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  user_name text,
  user_email text,
  segment text NOT NULL,
  site_type text NOT NULL,
  technologies text[] DEFAULT '{}'::text[],
  custom_notes text,
  created_at timestamptz NOT NULL DEFAULT timezone('utc'::text, now())
);
ALTER TABLE public.client_interests OWNER TO postgres;
ALTER TABLE public.client_interests ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON public.client_interests FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.client_interests TO service_role;
GRANT INSERT (user_id,user_name,user_email,segment,site_type,technologies,custom_notes)
  ON public.client_interests TO anon,authenticated;
GRANT SELECT (segment,technologies,created_at) ON public.client_interests TO authenticated;
CREATE POLICY client_interests_guest_submission ON public.client_interests
  FOR INSERT TO anon WITH CHECK (user_id IS NULL);
CREATE POLICY client_interests_own_submission ON public.client_interests
  FOR INSERT TO authenticated WITH CHECK (user_id=(SELECT auth.uid()));
CREATE POLICY client_interests_market_signals ON public.client_interests
  FOR SELECT TO authenticated USING (true);
-- The SELECT policy exposes ONLY segment/technologies/created_at via column ACLs.
-- This does not grant authority to a self-declared developer.

-- Remove table AND column grants before installing the cart/purchase allowlist.
DO $revoke_compatibility_columns$
DECLARE v_table text; v_column record; v_privilege text;
BEGIN
  FOREACH v_table IN ARRAY ARRAY['cart_items','marketplace_purchases','reviews'] LOOP
    EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE public.%I FROM PUBLIC,anon,authenticated',v_table);
    FOR v_column IN SELECT attname FROM pg_attribute WHERE attrelid=to_regclass(format('public.%I',v_table)) AND attnum>0 AND NOT attisdropped LOOP
      FOREACH v_privilege IN ARRAY ARRAY['SELECT','INSERT','UPDATE','REFERENCES'] LOOP
        EXECUTE format('REVOKE %s (%I) ON TABLE public.%I FROM PUBLIC,anon,authenticated',v_privilege,v_column.attname,v_table);
      END LOOP;
    END LOOP;
  END LOOP;
END
$revoke_compatibility_columns$;

-- The legacy cart FK targets projects, NOT marketplace_templates. No conversion
-- of product ids, prices or payment identity is attempted by this packet.
ALTER TABLE public.cart_items ENABLE ROW LEVEL SECURITY;
GRANT SELECT,DELETE ON public.cart_items TO authenticated;
GRANT INSERT (user_id,project_id) ON public.cart_items TO authenticated;
CREATE POLICY cart_items_read_own ON public.cart_items FOR SELECT TO authenticated
  USING (user_id=(SELECT auth.uid()));
CREATE POLICY cart_items_insert_own_visible_project ON public.cart_items FOR INSERT TO authenticated
  WITH CHECK (user_id=(SELECT auth.uid()) AND EXISTS (
    SELECT 1 FROM public.projects p WHERE p.id=cart_items.project_id AND p.show_in_gallery IS TRUE
  ));
CREATE POLICY cart_items_delete_own ON public.cart_items FOR DELETE TO authenticated
  USING (user_id=(SELECT auth.uid()));

-- Financial records may only be written by the existing trusted server.
ALTER TABLE public.marketplace_purchases ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.marketplace_purchases TO authenticated;
CREATE POLICY marketplace_purchases_read_party ON public.marketplace_purchases
  FOR SELECT TO authenticated
  USING (buyer_id=(SELECT auth.uid()) OR dev_id=(SELECT auth.uid()));

-- Keep the existing public-read, own-insert and own-delete review policies.
-- RLS does not protect TRUNCATE, so revoke it explicitly with the other grants.
GRANT SELECT ON public.reviews TO anon,authenticated;
GRANT INSERT (user_id,user_name,rating,comment,project_id,developer_id)
  ON public.reviews TO authenticated;
GRANT DELETE ON public.reviews TO authenticated;

DO $compatibility_postflight$
DECLARE v_table text; v_role text; v_privilege text; v_column record;
BEGIN
  FOREACH v_table IN ARRAY ARRAY['tasks','timeline_steps','marketplace_templates','cart_items','marketplace_purchases','client_interests','reviews'] LOOP
    IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid=to_regclass(format('public.%I',v_table))) THEN
      RAISE EXCEPTION 'Compatibility postflight: RLS not enabled on %',v_table;
    END IF;
    FOREACH v_role IN ARRAY ARRAY['anon','authenticated'] LOOP
      FOREACH v_privilege IN ARRAY ARRAY['TRUNCATE','TRIGGER','REFERENCES','MAINTAIN'] LOOP
        IF has_table_privilege(v_role,format('public.%I',v_table),v_privilege) THEN
          RAISE EXCEPTION 'Compatibility postflight: forbidden % on % to %',v_privilege,v_table,v_role;
        END IF;
      END LOOP;
    END LOOP;
  END LOOP;
  FOREACH v_privilege IN ARRAY ARRAY['INSERT','UPDATE','DELETE'] LOOP
    IF has_table_privilege('authenticated','public.marketplace_purchases',v_privilege) THEN
      RAISE EXCEPTION 'Compatibility postflight: client financial DML remains';
    END IF;
  END LOOP;
  FOR v_column IN SELECT attname FROM pg_attribute WHERE attrelid='public.marketplace_purchases'::regclass AND attnum>0 AND NOT attisdropped LOOP
    IF has_column_privilege('authenticated','public.marketplace_purchases',v_column.attname,'INSERT')
       OR has_column_privilege('authenticated','public.marketplace_purchases',v_column.attname,'UPDATE') THEN
      RAISE EXCEPTION 'Compatibility postflight: client financial column DML remains';
    END IF;
  END LOOP;
  IF has_column_privilege('authenticated','public.profiles','role','UPDATE')
     OR has_column_privilege('authenticated','public.profiles','verified','UPDATE')
     OR has_column_privilege('authenticated','public.client_interests','user_email','SELECT')
     OR has_column_privilege('authenticated','public.client_interests','custom_notes','SELECT') THEN
    RAISE EXCEPTION 'Compatibility postflight: authority or private questionnaire data exposed';
  END IF;
END
$compatibility_postflight$;

-- Shared staff authority matches src/lib/admin/access.ts. Never user_metadata.
CREATE FUNCTION public.is_susanoo_admin() RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $staff$
 SELECT auth.uid() IS NOT NULL AND (
  coalesce((coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb -> 'app_metadata' ->> 'is_admin')='true',false)
  OR auth.uid() IN ('f981bed8-1965-478b-84d1-c7de041731dc'::uuid,'9f285817-8dfd-48da-a797-c6caeda9906b'::uuid)
 );
$staff$;
ALTER FUNCTION public.is_susanoo_admin() OWNER TO postgres;
REVOKE ALL ON FUNCTION public.is_susanoo_admin() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.is_susanoo_admin() TO anon,authenticated,service_role;

-- Commercial details remain in the existing catalog, never operational projects.
ALTER TABLE public.marketplace_templates
 ADD COLUMN specifications jsonb NOT NULL DEFAULT '[]'::jsonb CHECK(jsonb_typeof(specifications)='array'),
 ADD COLUMN installments integer CHECK(installments BETWEEN 1 AND 12);
ALTER TABLE public.marketplace_templates ADD CONSTRAINT marketplace_templates_nonnegative_price CHECK(price>=0);
GRANT SELECT(specifications,installments) ON public.marketplace_templates TO anon,authenticated;
GRANT INSERT(specifications,installments) ON public.marketplace_templates TO authenticated;

-- Favorites support both existing project IDs and real commercial template IDs.
-- Preserve the column ACL: id/created_at remain unreadable to browser roles.
ALTER TABLE public.likes ADD COLUMN template_id uuid REFERENCES public.marketplace_templates(id) ON DELETE CASCADE;
ALTER TABLE public.likes ADD CONSTRAINT likes_user_id_template_id_key UNIQUE(user_id,template_id);
ALTER TABLE public.likes ADD CONSTRAINT likes_exactly_one_target CHECK((project_id IS NOT NULL)<>(template_id IS NOT NULL)) NOT VALID;
ALTER TABLE public.likes VALIDATE CONSTRAINT likes_exactly_one_target;
GRANT SELECT(template_id),INSERT(template_id) ON public.likes TO authenticated;
DROP POLICY h2c_likes_insert_own ON public.likes;
CREATE POLICY h2c_likes_insert_own ON public.likes FOR INSERT TO authenticated WITH CHECK (
 user_id=(select auth.uid()) AND (
  (project_id IS NOT NULL AND EXISTS(SELECT 1 FROM public.projects p WHERE p.id=project_id))
  OR (template_id IS NOT NULL AND EXISTS(SELECT 1 FROM public.marketplace_templates t WHERE t.id=template_id))
 )
);

-- Keep the existing reviews table for all catalog targets, with exactly one FK.
ALTER TABLE public.reviews ADD COLUMN template_id uuid REFERENCES public.marketplace_templates(id) ON DELETE CASCADE;
ALTER TABLE public.reviews DROP CONSTRAINT review_target_check;
ALTER TABLE public.reviews ADD CONSTRAINT review_target_check CHECK(num_nonnulls(project_id,developer_id,template_id)=1);
CREATE INDEX reviews_template_created_idx ON public.reviews(template_id,created_at DESC) WHERE template_id IS NOT NULL;
GRANT INSERT(template_id) ON public.reviews TO authenticated;
CREATE POLICY functional_review_visible_template ON public.reviews AS RESTRICTIVE FOR INSERT TO authenticated
 WITH CHECK(template_id IS NULL OR EXISTS(SELECT 1 FROM public.marketplace_templates t WHERE t.id=template_id AND t.status='approved'));

-- Membership rules preserve existing owners, including legacy empty arrays.
-- Unknown counterparties in legacy DMs are never inferred from message history.
ALTER TABLE public.chats ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.chats FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.chats TO authenticated;
GRANT INSERT(name,type,user_id,participants) ON public.chats TO authenticated;
GRANT UPDATE(name,is_pinned) ON public.chats TO authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.chats TO service_role;
CREATE POLICY functional_chats_read_member ON public.chats FOR SELECT TO authenticated USING (
 (select public.is_susanoo_admin()) OR user_id=(select auth.uid()) OR coalesce(participants,'{}'::uuid[]) @> ARRAY[(select auth.uid())]
);
CREATE POLICY functional_chats_insert ON public.chats FOR INSERT TO authenticated WITH CHECK (
 (select public.is_susanoo_admin()) OR (
 user_id=(select auth.uid()) AND (
  (type='support' AND participants=ARRAY[(select auth.uid())])
  OR (type IN ('dm','direct') AND cardinality(participants)=2 AND participants[1]<>participants[2]
    AND coalesce(participants,'{}'::uuid[]) @> ARRAY[(select auth.uid())]
    AND EXISTS(SELECT 1 FROM public.public_profiles p WHERE p.id=ANY(participants) AND p.id<>(select auth.uid())
      AND (p.role='developer' OR EXISTS(SELECT 1 FROM public.projects pr WHERE pr.client_id=p.id AND pr.developer_id=(select auth.uid())))))
 ))
);
CREATE POLICY functional_chats_rename_owner ON public.chats FOR UPDATE TO authenticated
 USING((select public.is_susanoo_admin()) OR user_id=(select auth.uid()))
 WITH CHECK((select public.is_susanoo_admin()) OR user_id=(select auth.uid()));

ALTER TABLE public.messages VALIDATE CONSTRAINT p0c11_message_context_xor;
DROP POLICY "Permitir full access para autenticados" ON public.messages;
DROP POLICY "Users can delete their own messages" ON public.messages;
DROP POLICY "Users can insert their own messages" ON public.messages;
DROP POLICY "Users can update their own messages" ON public.messages;
DROP POLICY "Users can view messages" ON public.messages;
REVOKE ALL ON public.messages FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.messages TO authenticated;
GRANT INSERT(project_id,chat_id,user_id,content,sender_name) ON public.messages TO authenticated;
GRANT UPDATE(content) ON public.messages TO authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.messages TO service_role;

CREATE FUNCTION public.can_read_susanoo_context(p_chat uuid,p_project uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $context$
 SELECT (p_chat IS NOT NULL)<>(p_project IS NOT NULL) AND (
  public.is_susanoo_admin()
  OR (p_chat IS NOT NULL AND EXISTS(SELECT 1 FROM public.chats c WHERE c.id=p_chat
     AND (c.user_id=auth.uid() OR coalesce(c.participants,'{}'::uuid[]) @> ARRAY[auth.uid()])))
  OR (p_project IS NOT NULL AND EXISTS(SELECT 1 FROM public.projects p WHERE p.id=p_project
     AND (p.client_id=auth.uid() OR p.developer_id=auth.uid())))
 );
$context$;
REVOKE ALL ON FUNCTION public.can_read_susanoo_context(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.can_read_susanoo_context(uuid,uuid) TO authenticated,service_role;
CREATE POLICY functional_messages_read_context ON public.messages FOR SELECT TO authenticated
 USING(public.can_read_susanoo_context(chat_id,project_id));
CREATE POLICY functional_messages_insert_own ON public.messages FOR INSERT TO authenticated
 WITH CHECK(user_id=(select auth.uid()) AND public.can_read_susanoo_context(chat_id,project_id));
CREATE POLICY functional_messages_edit_own ON public.messages FOR UPDATE TO authenticated
 USING((user_id=(select auth.uid()) OR (select public.is_susanoo_admin())) AND public.can_read_susanoo_context(chat_id,project_id))
 WITH CHECK((user_id=(select auth.uid()) OR (select public.is_susanoo_admin())) AND public.can_read_susanoo_context(chat_id,project_id));

CREATE INDEX functional_chats_owner_idx ON public.chats(user_id);
CREATE INDEX functional_chats_participants_idx ON public.chats USING gin(participants);
CREATE INDEX functional_messages_chat_created_idx ON public.messages(chat_id,created_at,id);
CREATE INDEX functional_messages_project_created_idx ON public.messages(project_id,created_at,id);

-- Only explicit support/contact actions invoke this RPC. No client role promotion.
CREATE FUNCTION public.ensure_own_chat(p_kind text,p_peer uuid DEFAULT NULL) RETURNS public.chats
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $ensure$
DECLARE v_uid uuid := auth.uid(); v_peer_name text; v_name text; v_chat public.chats;
BEGIN
 IF v_uid IS NULL THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Authentication required'; END IF;
 IF p_kind='support' AND p_peer IS NULL THEN
  PERFORM pg_advisory_xact_lock(hashtextextended('susanoo-support:'||v_uid::text,0));
  SELECT * INTO v_chat FROM public.chats WHERE type='support' AND user_id=v_uid ORDER BY created_at,id LIMIT 1;
  IF FOUND THEN RETURN v_chat; END IF;
  SELECT name INTO v_name FROM public.profiles WHERE id=v_uid;
  INSERT INTO public.chats(name,type,user_id,participants) VALUES('Suporte - '||coalesce(v_name,'Cliente'),'support',v_uid,ARRAY[v_uid]) RETURNING * INTO v_chat;
 ELSIF p_kind='dm' AND p_peer IS NOT NULL AND p_peer<>v_uid THEN
  SELECT name INTO v_peer_name FROM public.profiles WHERE id=p_peer AND (role='developer'
   OR EXISTS(SELECT 1 FROM public.projects p WHERE p.client_id=p_peer AND p.developer_id=v_uid));
  IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Recipient not available for this contact'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('susanoo-dm:'||least(v_uid::text,p_peer::text)||':'||greatest(v_uid::text,p_peer::text),0));
  SELECT * INTO v_chat FROM public.chats WHERE type IN ('dm','direct') AND coalesce(participants,'{}'::uuid[]) @> ARRAY[v_uid,p_peer] AND cardinality(participants)=2 ORDER BY created_at,id LIMIT 1;
  IF FOUND THEN RETURN v_chat; END IF;
  SELECT name INTO v_name FROM public.profiles WHERE id=v_uid;
  INSERT INTO public.chats(name,type,user_id,participants) VALUES('DM - '||coalesce(v_name,'Cliente')||' & '||coalesce(v_peer_name,'Desenvolvedor'),'dm',v_uid,ARRAY[v_uid,p_peer]) RETURNING * INTO v_chat;
 ELSE RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Invalid conversation kind';
 END IF;
 RETURN v_chat;
END
$ensure$;
ALTER FUNCTION public.ensure_own_chat(text,uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.ensure_own_chat(text,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.ensure_own_chat(text,uuid) TO authenticated;

-- Reuse the recovered attachment pipeline, without its unrelated legacy
-- project_files policy rewrite. Existing objects and public asset URLs stay intact.
-- P0-C8.2 local preparation: private attachment metadata, quotas, and legacy write freeze.
-- This migration has NOT been applied remotely.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('chat_attachments_v2', 'chat_attachments_v2', false, 5242880,
        array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public=false, file_size_limit=5242880,
  allowed_mime_types=excluded.allowed_mime_types;

create table if not exists public.message_attachments (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.messages(id) on delete cascade,
  uploader_id uuid not null references auth.users(id),
  bucket text not null default 'chat_attachments_v2' check (bucket='chat_attachments_v2'),
  storage_path text not null,
  mime_type text not null check (mime_type in ('image/jpeg','image/png','image/webp')),
  size_bytes bigint not null check (size_bytes > 0 and size_bytes <= 5242880),
  original_name text,
  created_at timestamptz not null default now(),
  constraint message_attachments_bucket_path_unique unique(bucket, storage_path)
);

create index if not exists message_attachments_message_id_idx on public.message_attachments(message_id);
create index if not exists message_attachments_uploader_id_idx on public.message_attachments(uploader_id);

alter table public.message_attachments enable row level security;
revoke all on public.message_attachments from anon, authenticated;
-- The browser can read attachment metadata for visible messages; all mutations
-- go through server routes using service_role.
grant select on public.message_attachments to authenticated;
grant select, insert, update, delete on public.message_attachments to service_role;

create policy p0c82_attachment_select on public.message_attachments
  for select to authenticated using (
    exists (select 1 from public.messages m where m.id=message_id)
  );

-- Serialize attachment creation on the parent message row, so simultaneous uploads cannot pass the cap.
create or replace function public.enforce_message_attachment_limit_p0c82()
returns trigger language plpgsql set search_path='' as $$
begin
  perform 1 from public.messages where id=new.message_id for update;
  if not found then raise exception 'message not found'; end if;
  if (select count(*) from public.message_attachments where message_id=new.message_id) >= 4 then
    raise exception 'maximum four attachments per message';
  end if;
  return new;
end;
$$;
create trigger message_attachments_limit_p0c82
  before insert on public.message_attachments
  for each row execute function public.enforce_message_attachment_limit_p0c82();

-- Rate events are intentionally inaccessible to browser roles; server routes use service credentials.
create table if not exists public.chat_attachment_upload_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists chat_attachment_upload_events_user_created_idx
  on public.chat_attachment_upload_events(user_id, created_at desc);
alter table public.chat_attachment_upload_events enable row level security;
revoke all on public.chat_attachment_upload_events from anon, authenticated;


-- P0-C8.3 local-only follow-up. Not applied to any remote Supabase project.

create schema if not exists p0c83_private;
revoke all on schema p0c83_private from public, anon, authenticated;
grant usage on schema p0c83_private to service_role;

create table if not exists public.p0c83_attachment_upload_reservations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  message_id uuid not null references public.messages(id) on delete cascade,
  idempotency_key uuid not null,
  storage_path text not null unique,
  mime_type text not null check (mime_type in ('image/jpeg','image/png','image/webp')),
  size_bytes bigint not null check (size_bytes > 0 and size_bytes <= 5242880),
  original_name text not null,
  status text not null default 'pending' check (status in ('pending','finalized','failed')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '15 minutes',
  unique(user_id,idempotency_key)
);
create index if not exists p0c83_attachment_reservations_message_idx
  on public.p0c83_attachment_upload_reservations(message_id,expires_at);
create index if not exists p0c83_attachment_reservations_rate_idx
  on public.p0c83_attachment_upload_reservations(user_id,created_at desc);
alter table public.p0c83_attachment_upload_reservations enable row level security;
revoke all on public.p0c83_attachment_upload_reservations from public, anon, authenticated;
grant select,insert,update,delete on public.p0c83_attachment_upload_reservations to service_role;

create table if not exists public.p0c83_attachment_orphan_cleanup (
  id bigint generated always as identity primary key,
  bucket text not null check (bucket='chat_attachments_v2'),
  storage_path text not null,
  reason text not null,
  created_at timestamptz not null default now(),
  retry_count integer not null default 0 check (retry_count >= 0),
  resolved_at timestamptz,
  unique(bucket,storage_path)
);
alter table public.p0c83_attachment_orphan_cleanup enable row level security;
revoke all on public.p0c83_attachment_orphan_cleanup from public,anon,authenticated;
grant select,insert,update on public.p0c83_attachment_orphan_cleanup to service_role;

-- Atomic per-user 20 prepares/10 minutes and per-message count/20 MiB reservation.
create or replace function p0c83_private.reserve_chat_attachment(
  p_user_id uuid,p_message_id uuid,p_key uuid,p_path text,p_mime text,p_size bigint,p_name text
) returns public.p0c83_attachment_upload_reservations
language plpgsql security definer set search_path='' as $$
declare
  existing_row public.p0c83_attachment_upload_reservations;
  current_count bigint;
  current_bytes bigint;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text,0));
  perform pg_advisory_xact_lock(hashtextextended(p_message_id::text,1));
  select * into existing_row from public.p0c83_attachment_upload_reservations
    where user_id=p_user_id and idempotency_key=p_key for update;
  if found then
    if existing_row.message_id<>p_message_id or existing_row.mime_type<>p_mime or existing_row.size_bytes<>p_size then
      raise exception 'IDEMPOTENCY_CONFLICT';
    end if;
    return existing_row;
  end if;
  if (select count(*) from public.chat_attachment_upload_events e
      where e.user_id=p_user_id and e.created_at>now()-interval '10 minutes') >= 20 then
    raise exception 'ATTACHMENT_RATE_LIMIT';
  end if;
  select count(*),coalesce(sum(size_bytes),0) into current_count,current_bytes
    from public.message_attachments where message_id=p_message_id;
  select current_count+count(*),current_bytes+coalesce(sum(size_bytes),0)
    into current_count,current_bytes from public.p0c83_attachment_upload_reservations
    where message_id=p_message_id and status='pending' and expires_at>now();
  if current_count >= 4 or current_count+1>4 then raise exception 'ATTACHMENT_COUNT_LIMIT'; end if;
  if current_bytes+p_size>20971520 then raise exception 'ATTACHMENT_MESSAGE_SIZE_LIMIT'; end if;
  insert into public.chat_attachment_upload_events(user_id) values(p_user_id);
  insert into public.p0c83_attachment_upload_reservations(user_id,message_id,idempotency_key,storage_path,mime_type,size_bytes,original_name)
    values(p_user_id,p_message_id,p_key,p_path,p_mime,p_size,p_name) returning * into existing_row;
  return existing_row;
end;
$$;
revoke all on function p0c83_private.reserve_chat_attachment(uuid,uuid,uuid,text,text,bigint,text) from public,anon,authenticated;
grant execute on function p0c83_private.reserve_chat_attachment(uuid,uuid,uuid,text,text,bigint,text) to service_role;

-- PostgREST exposes public by default; only the backend service role can invoke this wrapper.
create or replace function public.reserve_chat_attachment(
  p_user_id uuid,p_message_id uuid,p_key uuid,p_path text,p_mime text,p_size bigint,p_name text
) returns jsonb language sql security invoker set search_path='' as $$
  select to_jsonb(p0c83_private.reserve_chat_attachment(p_user_id,p_message_id,p_key,p_path,p_mime,p_size,p_name));
$$;
revoke all on function public.reserve_chat_attachment(uuid,uuid,uuid,text,text,bigint,text) from public,anon,authenticated;
grant execute on function public.reserve_chat_attachment(uuid,uuid,uuid,text,text,bigint,text) to service_role;

create or replace function p0c83_private.delete_chat_with_messages(p_chat_id uuid)
returns boolean language plpgsql security definer set search_path='' as $$
declare deleted_chats integer;
begin
  delete from public.messages where chat_id=p_chat_id;
  delete from public.chats where id=p_chat_id;
  get diagnostics deleted_chats = row_count;
  return deleted_chats=1;
end;
$$;
revoke all on function p0c83_private.delete_chat_with_messages(uuid) from public,anon,authenticated;
grant execute on function p0c83_private.delete_chat_with_messages(uuid) to service_role;
create or replace function public.delete_chat_with_messages(p_chat_id uuid)
returns boolean language sql security invoker set search_path='' as $$
  select p0c83_private.delete_chat_with_messages(p_chat_id);
$$;
revoke all on function public.delete_chat_with_messages(uuid) from public,anon,authenticated;
grant execute on function public.delete_chat_with_messages(uuid) to service_role;


REVOKE INSERT,DELETE ON public.message_attachments FROM anon,authenticated;
DROP POLICY p0c82_attachment_insert ON public.message_attachments;
DROP POLICY p0c82_attachment_delete ON public.message_attachments;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.message_attachments,public.chat_attachment_upload_events TO service_role;
GRANT USAGE,SELECT ON SEQUENCE public.chat_attachment_upload_events_id_seq,public.p0c83_attachment_orphan_cleanup_id_seq TO service_role;
-- P0-C8.5 local preparation: keep non-production Vercel preview URLs private.
-- Admin-only server routes are the sole readers/writers. No deployment runs here.

create table if not exists public.p0c85_project_previews (
  project_id uuid primary key references public.projects(id) on delete cascade,
  preview_url text not null check (preview_url ~ '^https://[a-zA-Z0-9.-]+\.vercel\.app(/.*)?$'),
  updated_at timestamptz not null default now()
);
alter table public.p0c85_project_previews enable row level security;
revoke all on public.p0c85_project_previews from public, anon, authenticated;
grant select, insert, update, delete on public.p0c85_project_previews to service_role;

comment on table public.p0c85_project_previews is
  'Admin-only registry for isolated Vercel preview deployments; never select from public project queries.';

-- New upload namespaces. No existing object is deleted, moved, or made public.
ALTER PUBLICATION supabase_realtime ADD TABLE public.message_attachments,public.notifications,public.projects,public.timeline_steps;
INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types) VALUES
 ('susanoo_public_assets','susanoo_public_assets',true,5242880,ARRAY['image/jpeg','image/png','image/webp']),
 ('marketplace-deliveries','marketplace-deliveries',false,104857600,ARRAY['application/zip','application/x-zip-compressed','application/octet-stream']),
 ('project_files_private','project_files_private',false,104857600,NULL);

CREATE POLICY functional_covers_read ON storage.objects FOR SELECT TO anon,authenticated USING(bucket_id='susanoo_public_assets');
CREATE POLICY functional_covers_insert ON storage.objects FOR INSERT TO authenticated WITH CHECK(
 bucket_id='susanoo_public_assets' AND (storage.foldername(name))[1]='covers' AND (storage.foldername(name))[2]=(select auth.uid())::text
 AND ((select public.is_susanoo_admin()) OR (select public.is_marketplace_seller_authorized()))
);
CREATE POLICY functional_covers_delete ON storage.objects FOR DELETE TO authenticated USING(
 bucket_id='susanoo_public_assets' AND (storage.foldername(name))[1]='covers' AND (storage.foldername(name))[2]=(select auth.uid())::text
);
CREATE POLICY functional_delivery_owner_read ON storage.objects FOR SELECT TO authenticated USING(
 bucket_id='marketplace-deliveries' AND (storage.foldername(name))[1]=(select auth.uid())::text AND (select public.is_marketplace_seller_authorized())
);
CREATE POLICY functional_delivery_owner_insert ON storage.objects FOR INSERT TO authenticated WITH CHECK(
 bucket_id='marketplace-deliveries' AND (storage.foldername(name))[1]=(select auth.uid())::text AND (select public.is_marketplace_seller_authorized())
);
CREATE POLICY functional_delivery_owner_delete ON storage.objects FOR DELETE TO authenticated USING(
 bucket_id='marketplace-deliveries' AND (storage.foldername(name))[1]=(select auth.uid())::text AND (select public.is_marketplace_seller_authorized())
);
CREATE POLICY functional_project_source_read ON storage.objects FOR SELECT TO authenticated USING(
 bucket_id='project_files_private' AND ((select public.is_susanoo_admin()) OR EXISTS(
 SELECT 1 FROM public.projects p WHERE p.id::text=(storage.foldername(storage.objects.name))[1]
 AND (p.client_id=(select auth.uid()) OR p.developer_id=(select auth.uid()))))
);
CREATE POLICY functional_project_source_insert ON storage.objects FOR INSERT TO authenticated WITH CHECK(
 bucket_id='project_files_private' AND ((select public.is_susanoo_admin()) OR EXISTS(
 SELECT 1 FROM public.projects p WHERE p.id::text=(storage.foldername(storage.objects.name))[1] AND p.developer_id=(select auth.uid()))))
;
CREATE POLICY functional_project_source_update ON storage.objects FOR UPDATE TO authenticated USING(
 bucket_id='project_files_private' AND ((select public.is_susanoo_admin()) OR EXISTS(
 SELECT 1 FROM public.projects p WHERE p.id::text=(storage.foldername(storage.objects.name))[1] AND p.developer_id=(select auth.uid()))))
 WITH CHECK(bucket_id='project_files_private' AND ((select public.is_susanoo_admin()) OR EXISTS(
 SELECT 1 FROM public.projects p WHERE p.id::text=(storage.foldername(storage.objects.name))[1] AND p.developer_id=(select auth.uid()))))
;
CREATE POLICY functional_project_source_delete ON storage.objects FOR DELETE TO authenticated USING(
 bucket_id='project_files_private' AND ((select public.is_susanoo_admin()) OR EXISTS(
 SELECT 1 FROM public.projects p WHERE p.id::text=(storage.foldername(storage.objects.name))[1] AND p.developer_id=(select auth.uid()))))
;

-- Restrictive fences prevent legacy permissive policies from opening private
-- namespaces. Signed object URLs for chat files are issued only by the server.
CREATE POLICY functional_private_storage_anon_read_fence ON storage.objects AS RESTRICTIVE FOR SELECT TO anon USING(
 bucket_id NOT IN ('chat_attachments_v2','marketplace-deliveries','project_files_private')
);
CREATE POLICY functional_private_storage_read_fence ON storage.objects AS RESTRICTIVE FOR SELECT TO authenticated USING(
 CASE WHEN bucket_id='chat_attachments_v2' THEN false
 WHEN bucket_id='marketplace-deliveries' THEN (storage.foldername(name))[1]=(select auth.uid())::text AND (select public.is_marketplace_seller_authorized())
 WHEN bucket_id='project_files_private' THEN (select public.is_susanoo_admin()) OR EXISTS(
 SELECT 1 FROM public.projects p WHERE p.id::text=(storage.foldername(storage.objects.name))[1] AND (p.client_id=(select auth.uid()) OR p.developer_id=(select auth.uid())))
 ELSE true END
);
CREATE POLICY functional_avatar_insert_fence ON storage.objects AS RESTRICTIVE FOR INSERT TO anon,authenticated WITH CHECK(
 bucket_id<>'avatars' OR (storage.foldername(name))[1]=(select auth.uid())::text
);
CREATE POLICY functional_avatar_update_fence ON storage.objects AS RESTRICTIVE FOR UPDATE TO anon,authenticated
 USING(bucket_id<>'avatars' OR (storage.foldername(name))[1]=(select auth.uid())::text)
 WITH CHECK(bucket_id<>'avatars' OR (storage.foldername(name))[1]=(select auth.uid())::text);
CREATE POLICY functional_avatar_delete_fence ON storage.objects AS RESTRICTIVE FOR DELETE TO anon,authenticated USING(
 bucket_id<>'avatars' OR (storage.foldername(name))[1]=(select auth.uid())::text
);
-- Legacy chat files have no message references in the reviewed catalog. Keep
-- every binary in place, but restrict these orphan files to trusted staff.
-- Any new message reference causes the preflight above to stop the entire script.
UPDATE storage.buckets SET public=false WHERE id='chat_attachments';
CREATE POLICY functional_legacy_chat_read_fence ON storage.objects AS RESTRICTIVE FOR SELECT TO anon,authenticated USING(
 bucket_id<>'chat_attachments' OR (select public.is_susanoo_admin())
);
CREATE POLICY functional_team_media_insert_fence ON storage.objects AS RESTRICTIVE FOR INSERT TO anon,authenticated WITH CHECK(
 bucket_id<>'teams_media' OR (select public.is_susanoo_admin())
);
CREATE POLICY functional_team_media_update_fence ON storage.objects AS RESTRICTIVE FOR UPDATE TO anon,authenticated
 USING(bucket_id<>'teams_media' OR (select public.is_susanoo_admin()))
 WITH CHECK(bucket_id<>'teams_media' OR (select public.is_susanoo_admin()));
CREATE POLICY functional_team_media_delete_fence ON storage.objects AS RESTRICTIVE FOR DELETE TO anon,authenticated USING(
 bucket_id<>'teams_media' OR (select public.is_susanoo_admin())
);
-- project_files remains a public legacy asset source. Its existing write freeze
-- is preserved; all future source uploads use project_files_private. No copying,
-- deleting, or inferred reclassification of these published assets occurs here.

-- Bounded manual cleanup processor state. It can only see the existing allowlisted bucket.
do $$ begin
  if exists (select 1 from public.p0c83_attachment_orphan_cleanup where retry_count > 5) then
    raise exception 'P0-C8.4 preflight failed: cleanup queue has retry_count above the supported maximum';
  end if;
end $$;
alter table public.p0c83_attachment_orphan_cleanup
  add column if not exists state text not null default 'PENDING',
  add column if not exists last_error text,
  add column if not exists updated_at timestamptz not null default now();
alter table public.p0c83_attachment_orphan_cleanup
  drop constraint if exists p0c84_cleanup_state_check;
alter table public.p0c83_attachment_orphan_cleanup
  add constraint p0c84_cleanup_state_check check (state in ('PENDING','PROCESSING','DONE','FAILED'));
alter table public.p0c83_attachment_orphan_cleanup
  drop constraint if exists p0c84_cleanup_retry_check;
alter table public.p0c83_attachment_orphan_cleanup
  add constraint p0c84_cleanup_retry_check check (retry_count between 0 and 5);
create index if not exists p0c84_cleanup_pending_idx
  on public.p0c83_attachment_orphan_cleanup(created_at,id) where state='PENDING';

CREATE SCHEMA p0c84_private;
REVOKE ALL ON SCHEMA p0c84_private FROM PUBLIC,anon,authenticated;
GRANT USAGE ON SCHEMA p0c84_private TO service_role;

create or replace function p0c84_private.claim_attachment_cleanup(p_limit integer)
returns setof public.p0c83_attachment_orphan_cleanup
language plpgsql security definer set search_path='' as $$
begin
  if p_limit is null or p_limit < 1 or p_limit > 10 then raise exception 'INVALID_BATCH_SIZE'; end if;
  return query
    with picked as (
      select id from public.p0c83_attachment_orphan_cleanup
      where bucket='chat_attachments_v2' and retry_count < 5 and (
        state in ('PENDING','FAILED') or (state='PROCESSING' and updated_at < now()-interval '15 minutes')
      )
      order by created_at,id limit p_limit for update skip locked
    ), claimed as (
      update public.p0c83_attachment_orphan_cleanup q
      set state='PROCESSING', retry_count=q.retry_count+1, updated_at=now(), last_error=null
      from picked where q.id=picked.id returning q.*
    ) select * from claimed;
end $$;
revoke all on function p0c84_private.claim_attachment_cleanup(integer) from public,anon,authenticated;
grant execute on function p0c84_private.claim_attachment_cleanup(integer) to service_role;
create or replace function public.p0c84_claim_attachment_cleanup(p_limit integer)
returns setof public.p0c83_attachment_orphan_cleanup
language sql security invoker set search_path='' as $$
  select * from p0c84_private.claim_attachment_cleanup(p_limit)
$$;
revoke all on function public.p0c84_claim_attachment_cleanup(integer) from public,anon,authenticated;
grant execute on function public.p0c84_claim_attachment_cleanup(integer) to service_role;


-- Narrow caller-bound membership change; browser roles cannot update participants.
-- A support deletion queues all private object paths before cascading metadata.
CREATE FUNCTION public.leave_chat(p_chat_id uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $leave$
DECLARE v_caller uuid:=auth.uid(); v_chat public.chats; v_changed integer;
BEGIN
 IF v_caller IS NULL OR p_chat_id IS NULL THEN RETURN false; END IF;
 SELECT * INTO v_chat FROM public.chats WHERE id=p_chat_id FOR UPDATE;
 IF NOT FOUND OR NOT (coalesce(v_chat.user_id=v_caller,false) OR coalesce(v_chat.participants,'{}'::uuid[]) @> ARRAY[v_caller]) THEN RETURN false; END IF;
 IF v_chat.type='support' AND v_chat.user_id=v_caller THEN
  INSERT INTO public.p0c83_attachment_orphan_cleanup(bucket,storage_path,reason)
  SELECT 'chat_attachments_v2',paths.storage_path,'support owner left chat' FROM (
   SELECT a.storage_path FROM public.message_attachments a JOIN public.messages m ON m.id=a.message_id WHERE m.chat_id=p_chat_id
   UNION SELECT r.storage_path FROM public.p0c83_attachment_upload_reservations r JOIN public.messages m ON m.id=r.message_id WHERE m.chat_id=p_chat_id
  ) paths ON CONFLICT(bucket,storage_path) DO NOTHING;
  DELETE FROM public.chats WHERE id=p_chat_id AND user_id=v_caller AND type='support';
 ELSE
  UPDATE public.chats SET participants=array_remove(coalesce(participants,'{}'::uuid[]),v_caller),
   user_id=CASE WHEN user_id=v_caller THEN NULL ELSE user_id END
  WHERE id=p_chat_id AND (user_id=v_caller OR coalesce(participants,'{}'::uuid[]) @> ARRAY[v_caller]);
 END IF;
 GET DIAGNOSTICS v_changed=ROW_COUNT;
 RETURN v_changed=1;
END;
$leave$;
ALTER FUNCTION public.leave_chat(uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.leave_chat(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.leave_chat(uuid) TO authenticated;

-- Retire the temporary Guard RPC after the Bridge has switched to leave_chat.
-- The current client no longer calls p0c11_leave_chat; keeping it callable by
-- browser roles would retain a SECURITY DEFINER endpoint with a second API.
DO $retire_legacy_leave_rpc$
BEGIN
  IF to_regprocedure('public.p0c11_leave_chat(uuid)') IS NOT NULL THEN
    EXECUTE 'REVOKE ALL ON FUNCTION public.p0c11_leave_chat(uuid) FROM PUBLIC, anon, authenticated';
  END IF;
END
$retire_legacy_leave_rpc$;

DO $functional_postflight$
DECLARE v_name text;
BEGIN
 FOREACH v_name IN ARRAY ARRAY['chats','messages','message_attachments','chat_attachment_upload_events','p0c83_attachment_upload_reservations','p0c83_attachment_orphan_cleanup','p0c85_project_previews'] LOOP
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid=('public.'||v_name)::regclass) THEN RAISE EXCEPTION 'Functional postflight: RLS missing on %',v_name; END IF;
 END LOOP;
 IF has_column_privilege('authenticated','public.likes','id','SELECT') OR has_column_privilege('authenticated','public.likes','created_at','SELECT')
 OR has_column_privilege('authenticated','public.profiles','role','UPDATE')
 OR has_column_privilege('authenticated','public.marketplace_templates','status','INSERT')
 OR has_table_privilege('authenticated','public.messages','DELETE')
 OR has_table_privilege('authenticated','public.chats','TRUNCATE')
 OR has_function_privilege('authenticated','public.reserve_chat_attachment(uuid,uuid,uuid,text,text,bigint,text)','EXECUTE')
 OR has_function_privilege('authenticated','public.p0c84_claim_attachment_cleanup(integer)','EXECUTE')
 OR has_function_privilege('anon','public.leave_chat(uuid)','EXECUTE')
 THEN RAISE EXCEPTION 'Functional postflight: excessive client privilege'; END IF;
 IF EXISTS(SELECT 1 FROM storage.buckets WHERE id IN ('chat_attachments_v2','marketplace-deliveries','project_files_private') AND public)
 THEN RAISE EXCEPTION 'Functional postflight: private bucket is public'; END IF;
END
$functional_postflight$;

DO $legacy_leave_rpc_postflight$
BEGIN
  IF to_regprocedure('public.p0c11_leave_chat(uuid)') IS NOT NULL THEN
    IF has_function_privilege('anon','public.p0c11_leave_chat(uuid)','EXECUTE')
       OR has_function_privilege('authenticated','public.p0c11_leave_chat(uuid)','EXECUTE') THEN
      RAISE EXCEPTION 'Functional postflight: temporary p0c11_leave_chat remains callable by browser roles';
    END IF;
  END IF;
END
$legacy_leave_rpc_postflight$;

COMMIT;
