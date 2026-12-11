-- NOT EXECUTED. PostgreSQL integration suite for a NEW, explicitly authorized
-- disposable database with the candidate already applied. Never use a retained
-- lab or Supabase Production. psql -X -v ON_ERROR_STOP=1 -v target_database=...
-- The runner must independently verify container/image/network/volume identity.
\set ON_ERROR_STOP on
SELECT current_database() = :'target_database'
 AND current_database() LIKE 'commerce_test_compatibility_%'
 AND current_user = 'postgres'
 AND current_setting('server_version_num')::integer BETWEEN 170000 AND 179999 AS target_ok \gset
\if :target_ok
\else
  \echo 'HOLD: explicit new disposable compatibility target required.'
  \quit 3
\endif

BEGIN;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='60s';
DO $fresh$
DECLARE v_table text; v_count bigint;
BEGIN
  FOREACH v_table IN ARRAY ARRAY['auth.users','public.profiles','public.projects',
    'public.tasks','public.timeline_steps','public.marketplace_templates',
    'public.marketplace_purchases','public.cart_items','public.reviews',
    'public.client_interests','public.marketplace_seller_authorizations'] LOOP
    EXECUTE format('SELECT count(*) FROM %s',v_table::regclass) INTO v_count;
    IF v_count<>0 THEN RAISE EXCEPTION 'HOLD: target is not an empty disposable database (%)',v_table; END IF;
  END LOOP;
END
$fresh$;

INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES
 ('fa100000-0000-4000-8000-000000000001','compat-client@example.invalid','{"full_name":"Synthetic client","role":"client"}'),
 ('fa100000-0000-4000-8000-000000000002','compat-self-dev@example.invalid','{"full_name":"Synthetic developer","role":"developer","is_admin":true}'),
 ('fa100000-0000-4000-8000-000000000003','compat-third@example.invalid','{"full_name":"Synthetic third","role":"client"}');
-- Minimal baselines without the Auth trigger need the same synthetic profiles.
INSERT INTO public.profiles(id,name,role) VALUES
 ('fa100000-0000-4000-8000-000000000001','Synthetic client','client'),
 ('fa100000-0000-4000-8000-000000000002','Synthetic developer','developer'),
 ('fa100000-0000-4000-8000-000000000003','Synthetic third','client') ON CONFLICT(id) DO NOTHING;
INSERT INTO public.projects(id,name,client_id,developer_id,show_in_gallery) VALUES
 ('fa200000-0000-4000-8000-000000000001','Synthetic gallery','fa100000-0000-4000-8000-000000000001','fa100000-0000-4000-8000-000000000002',true),
 ('fa200000-0000-4000-8000-000000000002','Synthetic third project','fa100000-0000-4000-8000-000000000003',null,false);
INSERT INTO public.tasks(id,project_id,title,status) VALUES
 ('fa300000-0000-4000-8000-000000000001','fa200000-0000-4000-8000-000000000001','Synthetic task','done'),
 ('fa300000-0000-4000-8000-000000000002','fa200000-0000-4000-8000-000000000002','Third task','todo');
INSERT INTO public.timeline_steps(project_id,title) VALUES
 ('fa200000-0000-4000-8000-000000000001','Synthetic step'),
 ('fa200000-0000-4000-8000-000000000002','Third step');

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','fa100000-0000-4000-8000-000000000002',true);
SELECT set_config('request.jwt.claims','{"sub":"fa100000-0000-4000-8000-000000000002","role":"authenticated","user_metadata":{"role":"developer","is_admin":true}}',true);
DO $self_declaration_denied$
BEGIN
  IF public.is_marketplace_seller_authorized() THEN RAISE EXCEPTION 'FAIL: metadata granted seller authority'; END IF;
  BEGIN
    INSERT INTO public.marketplace_templates(dev_id,name,category,demo_url,delivery_type,price)
    VALUES(auth.uid(),'Forged seller','SaaS','https://example.invalid','github',10);
    RAISE EXCEPTION 'FAIL: self-declared seller submitted';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END
$self_declaration_denied$;

RESET ROLE;
-- Represents an approved administrative server operation, never automatic
-- promotion of existing developers. Only synthetic identities are involved.
INSERT INTO public.marketplace_seller_authorizations(user_id,granted_by,updated_by)
VALUES('fa100000-0000-4000-8000-000000000002','fa100000-0000-4000-8000-000000000001','fa100000-0000-4000-8000-000000000001');
INSERT INTO public.marketplace_templates(id,dev_id,name,category,demo_url,delivery_type,price,status)
VALUES('fa400000-0000-4000-8000-000000000001','fa100000-0000-4000-8000-000000000002','Synthetic approved','SaaS','https://example.invalid','github',10,'approved');
INSERT INTO public.marketplace_purchases(template_id,buyer_id,dev_id,price_paid,platform_fee,dev_revenue,status)
VALUES('fa400000-0000-4000-8000-000000000001','fa100000-0000-4000-8000-000000000001','fa100000-0000-4000-8000-000000000002',10,1,9,'completed');

SET LOCAL ROLE authenticated;
DO $developer_allowed_and_constrained$
BEGIN
  IF NOT public.is_marketplace_seller_authorized() THEN RAISE EXCEPTION 'FAIL: trusted seller grant ineffective'; END IF;
  INSERT INTO public.marketplace_templates(dev_id,name,category,demo_url,delivery_type,price)
  VALUES(auth.uid(),'Synthetic pending','SaaS','https://example.invalid','github',10);
  IF (SELECT count(*) FROM public.tasks)<>1 OR (SELECT count(*) FROM public.timeline_steps)<>1 THEN
    RAISE EXCEPTION 'FAIL: developer work-item isolation';
  END IF;
  BEGIN
    UPDATE public.marketplace_templates SET status='approved' WHERE name='Synthetic pending';
    RAISE EXCEPTION 'FAIL: seller approved own item';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    UPDATE public.marketplace_templates SET dev_id='fa100000-0000-4000-8000-000000000003';
    RAISE EXCEPTION 'FAIL: seller changed ownership';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    UPDATE public.tasks SET status='done';
    RAISE EXCEPTION 'FAIL: developer has direct task writes';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END
$developer_allowed_and_constrained$;

SELECT set_config('request.jwt.claim.sub','fa100000-0000-4000-8000-000000000001',true);
SELECT set_config('request.jwt.claims','{"sub":"fa100000-0000-4000-8000-000000000001","role":"authenticated"}',true);
DO $client_isolation_and_financial_denial$
BEGIN
  IF (SELECT count(*) FROM public.tasks)<>1 OR (SELECT count(*) FROM public.timeline_steps)<>1 THEN
    RAISE EXCEPTION 'FAIL: client work-item isolation';
  END IF;
  IF (SELECT count(*) FROM public.marketplace_purchases)<>1 THEN RAISE EXCEPTION 'FAIL: buyer cannot read purchase'; END IF;
  INSERT INTO public.cart_items(user_id,project_id) VALUES(auth.uid(),'fa200000-0000-4000-8000-000000000001');
  INSERT INTO public.reviews(user_id,user_name,project_id,rating,comment)
  VALUES(auth.uid(),'Synthetic','fa200000-0000-4000-8000-000000000001',5,'Synthetic regression');
  UPDATE public.profiles SET phone='synthetic',website='https://example.invalid' WHERE id=auth.uid();
  INSERT INTO public.client_interests(user_id,user_name,user_email,segment,site_type,custom_notes)
  VALUES(auth.uid(),'Synthetic','synthetic@example.invalid','Agro','Landing','Private synthetic notes');
  BEGIN
    INSERT INTO public.cart_items(user_id,project_id) VALUES('fa100000-0000-4000-8000-000000000003','fa200000-0000-4000-8000-000000000001');
    RAISE EXCEPTION 'FAIL: forged cart owner';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    INSERT INTO public.marketplace_purchases(buyer_id,price_paid,platform_fee,dev_revenue,status) VALUES(auth.uid(),1,0,1,'completed');
    RAISE EXCEPTION 'FAIL: client can create financial approval';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    UPDATE public.marketplace_purchases SET status='completed';
    RAISE EXCEPTION 'FAIL: client can edit purchase';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    INSERT INTO public.reviews(user_id,user_name,project_id,rating,comment)
    VALUES('fa100000-0000-4000-8000-000000000003','Forged','fa200000-0000-4000-8000-000000000001',5,'Forged');
    RAISE EXCEPTION 'FAIL: forged review owner';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    UPDATE public.profiles SET role='admin' WHERE id=auth.uid();
    RAISE EXCEPTION 'FAIL: profile authority escalation';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    PERFORM user_email,custom_notes FROM public.client_interests;
    RAISE EXCEPTION 'FAIL: private survey data readable';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    TRUNCATE public.reviews;
    RAISE EXCEPTION 'FAIL: client can TRUNCATE reviews';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END
$client_isolation_and_financial_denial$;

SELECT set_config('request.jwt.claim.sub','fa100000-0000-4000-8000-000000000003',true);
SELECT set_config('request.jwt.claims','{"sub":"fa100000-0000-4000-8000-000000000003","role":"authenticated"}',true);
DO $third_party_denial$
BEGIN
  IF (SELECT count(*) FROM public.cart_items)<>0 OR (SELECT count(*) FROM public.marketplace_purchases)<>0 THEN
    RAISE EXCEPTION 'FAIL: third party reads cart or purchase';
  END IF;
  DELETE FROM public.cart_items;
  DELETE FROM public.reviews;
END
$third_party_denial$;
RESET ROLE;
DO $deletions_did_not_cross_owners$
BEGIN
  IF (SELECT count(*) FROM public.cart_items)<>1 OR (SELECT count(*) FROM public.reviews)<>1 THEN
    RAISE EXCEPTION 'FAIL: third party deleted another user data';
  END IF;
END
$deletions_did_not_cross_owners$;

SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claim.sub','',true);
SELECT set_config('request.jwt.claims','{"role":"anon"}',true);
DO $anonymous_denial$
BEGIN
  IF (SELECT count(*) FROM public.marketplace_templates)<>1 THEN RAISE EXCEPTION 'FAIL: anonymous draft visibility'; END IF;
  BEGIN
    PERFORM * FROM public.tasks;
    RAISE EXCEPTION 'FAIL: anonymous reads tasks';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    PERFORM * FROM public.cart_items;
    RAISE EXCEPTION 'FAIL: anonymous reads cart';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    PERFORM public.is_marketplace_seller_authorized();
    RAISE EXCEPTION 'FAIL: anonymous executes seller RPC';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    TRUNCATE public.marketplace_purchases;
    RAISE EXCEPTION 'FAIL: anonymous TRUNCATE purchases';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END
$anonymous_denial$;
RESET ROLE;

SET LOCAL ROLE service_role;
DO $service_api_compatibility$
BEGIN
  IF (SELECT count(*) FROM public.tasks)<>2 OR (SELECT count(*) FROM public.timeline_steps)<>2 THEN
    RAISE EXCEPTION 'FAIL: server cannot read all administrative work items';
  END IF;
  INSERT INTO public.tasks(id,project_id,title,status)
  VALUES('fa300000-0000-4000-8000-000000000003','fa200000-0000-4000-8000-000000000001','Server-created task','todo');
  INSERT INTO public.timeline_steps(id,project_id,title)
  VALUES('fa500000-0000-4000-8000-000000000001','fa200000-0000-4000-8000-000000000001','Server-created step');
  IF NOT EXISTS(SELECT 1 FROM public.tasks WHERE id='fa300000-0000-4000-8000-000000000003')
     OR NOT EXISTS(SELECT 1 FROM public.timeline_steps WHERE id='fa500000-0000-4000-8000-000000000001') THEN
    RAISE EXCEPTION 'FAIL: server work-item inserts did not persist';
  END IF;
  UPDATE public.tasks SET status='doing' WHERE id='fa300000-0000-4000-8000-000000000001';
  UPDATE public.timeline_steps SET title='Server edit' WHERE project_id='fa200000-0000-4000-8000-000000000001';
  DELETE FROM public.tasks WHERE id='fa300000-0000-4000-8000-000000000003';
  DELETE FROM public.timeline_steps WHERE id='fa500000-0000-4000-8000-000000000001';
  IF (SELECT count(*) FROM public.tasks)<>2 OR (SELECT count(*) FROM public.timeline_steps)<>2 THEN
    RAISE EXCEPTION 'FAIL: server work-item creation/deletion did not preserve the expected rows';
  END IF;
  UPDATE public.marketplace_templates SET status='rejected' WHERE name='Synthetic pending';
  IF (SELECT count(*) FROM public.client_interests)<>1 THEN RAISE EXCEPTION 'FAIL: server cannot read surveys'; END IF;
END
$service_api_compatibility$;
RESET ROLE;
ROLLBACK;

SELECT NOT EXISTS(SELECT 1 FROM auth.users WHERE id IN
 ('fa100000-0000-4000-8000-000000000001','fa100000-0000-4000-8000-000000000002','fa100000-0000-4000-8000-000000000003'))
 AND NOT EXISTS(SELECT 1 FROM public.projects WHERE id IN
 ('fa200000-0000-4000-8000-000000000001','fa200000-0000-4000-8000-000000000002'))
 AND (SELECT count(*) FROM public.tasks)=0
 AND (SELECT count(*) FROM public.profiles)=0
 AND (SELECT count(*) FROM public.timeline_steps)=0
 AND (SELECT count(*) FROM public.cart_items)=0
 AND (SELECT count(*) FROM public.reviews)=0
 AND (SELECT count(*) FROM public.marketplace_templates)=0
 AND (SELECT count(*) FROM public.marketplace_purchases)=0
 AND (SELECT count(*) FROM public.client_interests)=0
 AND (SELECT count(*) FROM public.marketplace_seller_authorizations)=0 AS no_residue \gset
\if :no_residue
  \echo 'PASS: compatibility suite; fixture transaction rolled back.'
\else
  \echo 'FAIL: fixture residue detected.'
  \quit 3
\endif
