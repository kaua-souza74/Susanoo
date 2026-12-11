-- PostgreSQL assertions for a disposable Supabase-compatible database.
-- No pgTAP dependency. Requires the isolated marketplace schema plus the
-- marketplace_templates_rls_candidate.sql candidate. Every fixture is rolled back.
\set ON_ERROR_STOP on

BEGIN;

INSERT INTO auth.users
  (id,aud,role,email,encrypted_password,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
VALUES
  ('a1000000-0000-4000-8000-000000000001','authenticated','authenticated','market-seller-a@example.invalid','','{}','{"full_name":"Seller A","role":"developer"}',now(),now()),
  ('a1000000-0000-4000-8000-000000000002','authenticated','authenticated','market-seller-b@example.invalid','','{}','{"full_name":"Seller B","role":"developer"}',now(),now()),
  ('a1000000-0000-4000-8000-000000000003','authenticated','authenticated','market-client@example.invalid','','{}','{"full_name":"Client","role":"client"}',now(),now()),
  ('a1000000-0000-4000-8000-000000000004','authenticated','authenticated','market-admin@example.invalid','','{"is_admin":true}','{"full_name":"Admin","role":"client"}',now(),now());

DO $assert_signup_fixture$
BEGIN
  IF (SELECT role FROM public.profiles WHERE id='a1000000-0000-4000-8000-000000000001') <> 'developer' THEN
    RAISE EXCEPTION 'FAIL: fixture no longer reproduces the current user-metadata role trigger';
  END IF;
  IF public.is_marketplace_seller_authorized() THEN
    RAISE EXCEPTION 'FAIL: a newly self-declared developer unexpectedly has seller authority';
  END IF;
  RAISE NOTICE 'PASS: user_metadata developer profile does not grant seller authority';
END;
$assert_signup_fixture$;

INSERT INTO public.marketplace_templates
  (id,dev_id,name,description,category,demo_url,delivery_type,github_url,zip_url,price,tags,cover_images,status)
VALUES
  ('41000000-0000-4000-8000-000000000001','a1000000-0000-4000-8000-000000000001','Approved fixture','Public item','SaaS','https://example.invalid/demo','github','https://example.invalid/repo',null,10,'{}','{}','approved'),
  ('41000000-0000-4000-8000-000000000002','a1000000-0000-4000-8000-000000000001','Pending A','Private draft','SaaS','https://example.invalid/pending','github','https://example.invalid/private',null,20,'{}','{}','pending'),
  ('41000000-0000-4000-8000-000000000003','a1000000-0000-4000-8000-000000000002','Pending B','Private draft','SaaS','https://example.invalid/other','github','https://example.invalid/private',null,30,'{}','{}','pending'),
  ('41000000-0000-4000-8000-000000000004','a1000000-0000-4000-8000-000000000001','Rejected A','Rejected item','SaaS','https://example.invalid/rejected','github','https://example.invalid/private',null,40,'{}','{}','rejected');

DO $assert_acl_matrix$
BEGIN
  IF has_table_privilege('anon','public.marketplace_templates','SELECT')
     OR has_table_privilege('anon','public.marketplace_templates','INSERT')
     OR has_table_privilege('anon','public.marketplace_templates','UPDATE')
     OR has_table_privilege('anon','public.marketplace_templates','DELETE')
     OR has_table_privilege('anon','public.marketplace_templates','TRUNCATE')
     OR has_table_privilege('anon','public.marketplace_templates','TRIGGER')
     OR has_table_privilege('anon','public.marketplace_templates','REFERENCES') THEN
    RAISE EXCEPTION 'FAIL: anon has unexpected table-level marketplace privilege';
  END IF;
  IF has_table_privilege('authenticated','public.marketplace_templates','SELECT')
     OR has_table_privilege('authenticated','public.marketplace_templates','INSERT')
     OR has_table_privilege('authenticated','public.marketplace_templates','UPDATE')
     OR has_table_privilege('authenticated','public.marketplace_templates','DELETE')
     OR has_table_privilege('authenticated','public.marketplace_templates','TRUNCATE')
     OR has_table_privilege('authenticated','public.marketplace_templates','TRIGGER')
     OR has_table_privilege('authenticated','public.marketplace_templates','REFERENCES') THEN
    RAISE EXCEPTION 'FAIL: authenticated has unexpected table-level marketplace privilege';
  END IF;
  IF has_table_privilege('authenticated','public.marketplace_seller_authorizations','SELECT')
     OR has_table_privilege('authenticated','public.marketplace_seller_authorizations','INSERT')
     OR has_table_privilege('authenticated','public.marketplace_seller_authorizations','UPDATE')
     OR has_table_privilege('authenticated','public.marketplace_seller_authorizations','DELETE')
     OR has_function_privilege('anon','public.is_marketplace_seller_authorized()','EXECUTE')
     OR NOT has_function_privilege('authenticated','public.is_marketplace_seller_authorized()','EXECUTE') THEN
    RAISE EXCEPTION 'FAIL: trusted seller authorization ACL differs';
  END IF;
  IF has_column_privilege('anon','public.marketplace_templates','github_url','SELECT')
     OR has_column_privilege('anon','public.marketplace_templates','zip_url','SELECT')
     OR has_column_privilege('authenticated','public.marketplace_templates','github_url','SELECT')
     OR has_column_privilege('authenticated','public.marketplace_templates','zip_url','SELECT')
     OR has_column_privilege('authenticated','public.marketplace_templates','status','INSERT')
     OR has_column_privilege('authenticated','public.marketplace_templates','dev_id','UPDATE')
     OR has_column_privilege('authenticated','public.marketplace_templates','status','UPDATE') THEN
    RAISE EXCEPTION 'FAIL: marketplace private/privileged column ACL differs';
  END IF;
  RAISE NOTICE 'PASS: table and column ACL matrix';
END;
$assert_acl_matrix$;

SELECT set_config('request.jwt.claim.sub','',true);
SELECT set_config('request.jwt.claims','{"role":"anon"}',true);
SET LOCAL ROLE anon;
DO $assert_anon$
BEGIN
  IF (SELECT count(*) FROM public.marketplace_templates WHERE id='41000000-0000-4000-8000-000000000001') <> 1 THEN
    RAISE EXCEPTION 'FAIL: anon cannot see approved public catalog product';
  END IF;
  IF (SELECT count(*) FROM public.marketplace_templates WHERE status IN ('pending','rejected')) <> 0 THEN
    RAISE EXCEPTION 'FAIL: anon sees a non-approved product';
  END IF;
  BEGIN
    PERFORM github_url FROM public.marketplace_templates LIMIT 1;
    RAISE EXCEPTION 'FAIL: anon read github_url';
  EXCEPTION WHEN insufficient_privilege THEN
    RAISE NOTICE 'PASS: anon cannot read private delivery URL';
  END;
  BEGIN
    INSERT INTO public.marketplace_templates(dev_id,name,description,category,demo_url,delivery_type,price)
    VALUES ('a1000000-0000-4000-8000-000000000001','anon','no','SaaS','https://example.invalid','github',1);
    RAISE EXCEPTION 'FAIL: anon inserted a marketplace product';
  EXCEPTION WHEN insufficient_privilege THEN
    RAISE NOTICE 'PASS: anon cannot submit products';
  END;
END;
$assert_anon$;
RESET ROLE;

SELECT set_config('request.jwt.claim.sub','a1000000-0000-4000-8000-000000000001',true);
SELECT set_config('request.jwt.claims','{"role":"authenticated","sub":"a1000000-0000-4000-8000-000000000001"}',true);
SET LOCAL ROLE authenticated;
DO $assert_unauthorized_developer$
BEGIN
  IF NOT (SELECT p.role='developer' FROM public.profiles p WHERE p.id=(SELECT auth.uid())) THEN
    RAISE EXCEPTION 'FAIL: user-controlled signup metadata did not create the adversarial developer profile';
  END IF;
  IF public.is_marketplace_seller_authorized() THEN
    RAISE EXCEPTION 'FAIL: unapproved self-declared developer passed trusted authorization';
  END IF;
  IF (SELECT count(*) FROM public.marketplace_templates WHERE id='41000000-0000-4000-8000-000000000003') <> 0 THEN
    RAISE EXCEPTION 'FAIL: developer can read another developer pending product';
  END IF;
  IF (SELECT count(*) FROM public.marketplace_templates WHERE id='41000000-0000-4000-8000-000000000002') <> 0 THEN
    RAISE EXCEPTION 'FAIL: unapproved seller can read private submission';
  END IF;
  BEGIN
    INSERT INTO public.marketplace_templates(dev_id,name,description,category,demo_url,delivery_type,price)
    VALUES ('a1000000-0000-4000-8000-000000000001','Self declared','no','SaaS','https://example.invalid','github',1);
    RAISE EXCEPTION 'FAIL: user_metadata developer submitted without admin authorization';
  EXCEPTION WHEN insufficient_privilege THEN
    RAISE NOTICE 'PASS: metadata self-declaration cannot submit';
  END;
  BEGIN
    INSERT INTO public.marketplace_seller_authorizations(user_id,granted_by,updated_by)
    VALUES ('a1000000-0000-4000-8000-000000000001','a1000000-0000-4000-8000-000000000004','a1000000-0000-4000-8000-000000000004');
    RAISE EXCEPTION 'FAIL: authenticated user wrote seller authorization';
  EXCEPTION WHEN insufficient_privilege THEN
    RAISE NOTICE 'PASS: authenticated cannot grant seller authority';
  END;
  BEGIN
    UPDATE public.marketplace_templates SET status='approved' WHERE id='41000000-0000-4000-8000-000000000002';
    RAISE EXCEPTION 'FAIL: developer self-approved a product';
  EXCEPTION WHEN insufficient_privilege THEN
    RAISE NOTICE 'PASS: developer cannot self-approve';
  END;
  BEGIN
    DELETE FROM public.marketplace_templates WHERE id='41000000-0000-4000-8000-000000000002';
    RAISE EXCEPTION 'FAIL: developer deleted a product';
  EXCEPTION WHEN insufficient_privilege THEN
    RAISE NOTICE 'PASS: developer cannot delete products';
  END;
  BEGIN
    TRUNCATE public.marketplace_templates;
    RAISE EXCEPTION 'FAIL: developer truncated marketplace_templates';
  EXCEPTION WHEN insufficient_privilege THEN
    RAISE NOTICE 'PASS: developer cannot truncate catalog';
  END;
  BEGIN
    UPDATE public.profiles SET role='developer' WHERE id=(SELECT auth.uid());
    RAISE EXCEPTION 'FAIL: authenticated user changed profile role';
  EXCEPTION WHEN insufficient_privilege THEN
    RAISE NOTICE 'PASS: profile role remains server-managed after signup';
  END;
END;
$assert_unauthorized_developer$;
RESET ROLE;

SELECT set_config('request.jwt.claim.sub','a1000000-0000-4000-8000-000000000004',true);
SELECT set_config('request.jwt.claims','{"role":"authenticated","sub":"a1000000-0000-4000-8000-000000000004","app_metadata":{"is_admin":true}}',true);
SET LOCAL ROLE authenticated;
DO $assert_forged_admin$
BEGIN
  BEGIN
    UPDATE public.marketplace_templates SET status='approved' WHERE id='41000000-0000-4000-8000-000000000002';
    RAISE EXCEPTION 'FAIL: browser admin claim moderated directly';
  EXCEPTION WHEN insufficient_privilege THEN
    RAISE NOTICE 'PASS: browser admin claim does not confer table authority';
  END;
END;
$assert_forged_admin$;
RESET ROLE;

-- This represents the privileged server operation after it has authenticated
-- the admin request. Its application route is independently checked in the
-- local Node test; clients cannot assume this database role.
SET LOCAL ROLE service_role;
INSERT INTO public.marketplace_seller_authorizations(user_id,granted_by,updated_by)
VALUES ('a1000000-0000-4000-8000-000000000001','a1000000-0000-4000-8000-000000000004','a1000000-0000-4000-8000-000000000004');
RESET ROLE;

SELECT set_config('request.jwt.claim.sub','a1000000-0000-4000-8000-000000000001',true);
SELECT set_config('request.jwt.claims','{"role":"authenticated","sub":"a1000000-0000-4000-8000-000000000001"}',true);
SET LOCAL ROLE authenticated;
DO $assert_authorized_developer$
BEGIN
  IF NOT public.is_marketplace_seller_authorized() THEN
    RAISE EXCEPTION 'FAIL: admin-granted seller authorization not recognized';
  END IF;
  IF (SELECT count(*) FROM public.marketplace_templates WHERE id='41000000-0000-4000-8000-000000000002') <> 1
     OR (SELECT count(*) FROM public.marketplace_templates WHERE id='41000000-0000-4000-8000-000000000004') <> 1
     OR (SELECT count(*) FROM public.marketplace_templates WHERE id='41000000-0000-4000-8000-000000000003') <> 0 THEN
    RAISE EXCEPTION 'FAIL: owner/third-party visibility contract differs';
  END IF;
  INSERT INTO public.marketplace_templates(dev_id,name,description,category,demo_url,delivery_type,github_url,zip_url,price,tags,cover_images)
  VALUES ((SELECT auth.uid()),'Authorized pending','Description','SaaS','https://example.invalid/new','github','https://example.invalid/repo',null,50,'{}','{}');
  IF (SELECT count(*) FROM public.marketplace_templates WHERE name='Authorized pending' AND status='pending' AND dev_id=(SELECT auth.uid())) <> 1 THEN
    RAISE EXCEPTION 'FAIL: authorized submission was not created as pending';
  END IF;
  RAISE NOTICE 'PASS: admin-authorized seller submitted own product as pending';
  BEGIN
    INSERT INTO public.marketplace_templates(dev_id,name,description,category,demo_url,delivery_type,price,status)
    VALUES ((SELECT auth.uid()),'Forged status','no','SaaS','https://example.invalid','github',1,'approved');
    RAISE EXCEPTION 'FAIL: developer chose an approved initial status';
  EXCEPTION WHEN insufficient_privilege THEN
    RAISE NOTICE 'PASS: developer cannot choose initial status';
  END;
  BEGIN
    INSERT INTO public.marketplace_templates(dev_id,name,description,category,demo_url,delivery_type,price)
    VALUES ('a1000000-0000-4000-8000-000000000002','Forged seller','no','SaaS','https://example.invalid','github',1);
    RAISE EXCEPTION 'FAIL: developer submitted for another seller';
  EXCEPTION WHEN insufficient_privilege THEN
    RAISE NOTICE 'PASS: seller cannot forge dev_id';
  END;
  BEGIN
    INSERT INTO public.marketplace_templates(dev_id,name,description,category,demo_url,delivery_type,zip_url,price)
    VALUES ((SELECT auth.uid()),'Legacy public ZIP','no','SaaS','https://example.invalid','zip','https://example.invalid/storage/v1/object/public/project_files/marketplace_zips/old.zip',1);
    RAISE EXCEPTION 'FAIL: exact legacy ZIP guard did not reject public path';
  EXCEPTION WHEN insufficient_privilege THEN
    RAISE NOTICE 'PASS: RLS prevents seller from submitting legacy public ZIP path';
  END;
  BEGIN
    UPDATE public.marketplace_templates SET dev_id='a1000000-0000-4000-8000-000000000002' WHERE id='41000000-0000-4000-8000-000000000002';
    RAISE EXCEPTION 'FAIL: developer changed dev_id';
  EXCEPTION WHEN insufficient_privilege THEN
    RAISE NOTICE 'PASS: developer cannot change dev_id';
  END;
END;
$assert_authorized_developer$;
RESET ROLE;

SET LOCAL ROLE service_role;
DO $assert_server_moderation$
BEGIN
  BEGIN
    INSERT INTO public.marketplace_templates
      (dev_id,name,description,category,demo_url,delivery_type,zip_url,price)
    VALUES ('a1000000-0000-4000-8000-000000000001','Legacy ZIP guard probe','no','SaaS','https://example.invalid','zip','https://example.invalid/storage/v1/object/public/project_files/marketplace_zips/guard-probe.zip',1);
    RAISE EXCEPTION 'FAIL: NOT VALID legacy ZIP CHECK did not reject a new public path';
  EXCEPTION WHEN check_violation THEN
    RAISE NOTICE 'PASS: NOT VALID legacy ZIP CHECK rejects new public path';
  END;
  UPDATE public.marketplace_templates SET status='approved'
  WHERE id='41000000-0000-4000-8000-000000000002' AND status='pending';
  IF NOT FOUND THEN RAISE EXCEPTION 'FAIL: server could not approve pending fixture'; END IF;
  UPDATE public.marketplace_templates SET status='rejected'
  WHERE id='41000000-0000-4000-8000-000000000003' AND status='pending';
  IF NOT FOUND THEN RAISE EXCEPTION 'FAIL: server could not reject pending fixture'; END IF;
  BEGIN
    UPDATE public.marketplace_templates SET status='published' WHERE id='41000000-0000-4000-8000-000000000004';
    RAISE EXCEPTION 'FAIL: unsupported status was accepted';
  EXCEPTION WHEN check_violation THEN
    RAISE NOTICE 'PASS: status CHECK still rejects unsupported state';
  END;
  BEGIN
    UPDATE public.marketplace_templates SET delivery_type='tar' WHERE id='41000000-0000-4000-8000-000000000004';
    RAISE EXCEPTION 'FAIL: unsupported delivery type was accepted';
  EXCEPTION WHEN check_violation THEN
    RAISE NOTICE 'PASS: delivery_type CHECK still rejects unsupported value';
  END;
END;
$assert_server_moderation$;
RESET ROLE;

ROLLBACK;

DO $assert_fixture_rollback$
BEGIN
  IF EXISTS (SELECT 1 FROM auth.users WHERE id::text LIKE 'a1000000-0000-4000-8000-%')
     OR EXISTS (SELECT 1 FROM public.marketplace_templates WHERE id::text LIKE '41000000-0000-4000-8000-%')
     OR EXISTS (SELECT 1 FROM public.marketplace_seller_authorizations WHERE user_id::text LIKE 'a1000000-0000-4000-8000-%') THEN
    RAISE EXCEPTION 'FAIL: marketplace test fixtures survived transaction rollback';
  END IF;
  RAISE NOTICE 'PASS: rollback removed all synthetic users, profiles, products, and seller authorizations';
END;
$assert_fixture_rollback$;
