-- REVIEW CANDIDATE, NOT RELEASE APPROVED. Prepared against the SELECT-only
-- catalog of project dgbubqnzzttdkmlnifsa (SUSANOO), 2026-11-20, PostgreSQL 17.11.
-- No remote writes were executed while preparing this file.
-- Required executor step: verify the project ref/endpoint independently BEFORE
-- sending SQL; database name 'postgres' alone does not identify a Supabase project.
-- The verified executor must set susanoo.compatibility.approved_database to
-- the exact approved database for this invocation. With no executor approval,
-- this file fails closed. This setting is not proof of endpoint identity.
-- Publish and verify the compatible admin APIs before the work-items cutover.
-- This packet does NOT fix legacy chat membership, messages, Storage, deploy
-- artifacts, missing attachment RPCs or existing developer assignments.
-- Do not interpret its successful COMMIT as approval of those modules.
-- All sections share one transaction; any error must stop execution.

BEGIN;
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
      ('profiles','5882dbc0c3c741004a8e8047f2887d80'),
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

COMMIT;
