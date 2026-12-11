\set ON_ERROR_STOP on
SELECT current_database()=:'target_database' AND current_database() LIKE 'commerce_test_compatibility_%'
 AND current_user='postgres' AND current_setting('susanoo.compatibility.approved_database',true)=current_database() AS target_ok \gset
\if :target_ok
\else
 \echo 'HOLD: exact authorized disposable target required'
 \quit 3
\endif
BEGIN;
SET LOCAL statement_timeout='60s';
DO $empty$ DECLARE n text; c bigint; BEGIN
 FOREACH n IN ARRAY ARRAY['auth.users','public.profiles','public.projects','public.likes','public.chats','public.messages','public.notifications','public.message_attachments','storage.objects'] LOOP
 EXECUTE format('SELECT count(*) FROM %s',n::regclass) INTO c;
 IF c<>0 THEN RAISE EXCEPTION 'HOLD: nonempty target %',n; END IF; END LOOP;
END $empty$;
INSERT INTO auth.users(id,email,raw_user_meta_data,raw_app_meta_data) VALUES
 ('fc100000-0000-4000-8000-000000000001','functional-client@example.invalid','{"name":"Client","role":"client"}','{}'),
 ('fc100000-0000-4000-8000-000000000002','functional-dev@example.invalid','{"name":"Developer","role":"developer","is_admin":true}','{}'),
 ('fc100000-0000-4000-8000-000000000003','functional-third@example.invalid','{"name":"Third","role":"client"}','{}'),
 ('fc100000-0000-4000-8000-000000000004','functional-admin@example.invalid','{"name":"Staff","role":"client"}','{"is_admin":true}');
INSERT INTO public.profiles(id,name,role) VALUES
 ('fc100000-0000-4000-8000-000000000001','Client','client'),
 ('fc100000-0000-4000-8000-000000000002','Developer','developer'),
 ('fc100000-0000-4000-8000-000000000003','Third','client'),
 ('fc100000-0000-4000-8000-000000000004','Staff','client') ON CONFLICT(id) DO NOTHING;
INSERT INTO public.projects(id,name,client_id,developer_id,show_in_gallery) VALUES
 ('fc200000-0000-4000-8000-000000000001','Owned public project','fc100000-0000-4000-8000-000000000001','fc100000-0000-4000-8000-000000000002',true),
 ('fc200000-0000-4000-8000-000000000002','Other private project','fc100000-0000-4000-8000-000000000003',null,false);
INSERT INTO public.chats(id,name,type,user_id,participants) VALUES
 ('fc300000-0000-4000-8000-000000000001','Legacy owner support','support','fc100000-0000-4000-8000-000000000001','{}'),
 ('fc300000-0000-4000-8000-000000000002','Private third support','support','fc100000-0000-4000-8000-000000000003',ARRAY['fc100000-0000-4000-8000-000000000003'::uuid]);
INSERT INTO public.messages(id,chat_id,user_id,content) VALUES
 ('fc400000-0000-4000-8000-000000000001','fc300000-0000-4000-8000-000000000001','fc100000-0000-4000-8000-000000000001','Synthetic text'),
 ('fc400000-0000-4000-8000-000000000002','fc300000-0000-4000-8000-000000000002','fc100000-0000-4000-8000-000000000003','Third synthetic text');
INSERT INTO public.notifications(id,title,content,user_id) VALUES
 ('fc500000-0000-4000-8000-000000000001','Own','Synthetic','fc100000-0000-4000-8000-000000000001'),
 ('fc500000-0000-4000-8000-000000000002','Third','Synthetic','fc100000-0000-4000-8000-000000000003'),
 ('fc500000-0000-4000-8000-000000000003','Broadcast','Synthetic',null);
INSERT INTO public.marketplace_templates(id,dev_id,name,category,demo_url,delivery_type,price,status) VALUES
 ('fc600000-0000-4000-8000-000000000001','fc100000-0000-4000-8000-000000000002','Approved','Test','https://example.invalid','github',22,'approved');
INSERT INTO public.marketplace_templates(id,dev_id,name,category,demo_url,delivery_type,price,status) VALUES
 ('fc600000-0000-4000-8000-000000000002','fc100000-0000-4000-8000-000000000002','Pending','Test','https://example.invalid/pending','github',22,'pending');

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','fc100000-0000-4000-8000-000000000001',true);
SELECT set_config('request.jwt.claims','{"sub":"fc100000-0000-4000-8000-000000000001","role":"authenticated","user_metadata":{"is_admin":true}}',true);
DO $client$ DECLARE a public.chats; b public.chats; v uuid; BEGIN
 INSERT INTO public.reviews(user_id,user_name,template_id,rating,comment) VALUES(auth.uid(),'Synthetic reviewer','fc600000-0000-4000-8000-000000000001',5,'Synthetic review');
 BEGIN INSERT INTO public.reviews(user_id,user_name,template_id,rating,comment) VALUES(auth.uid(),'Synthetic reviewer','fc600000-0000-4000-8000-000000000002',5,'Forbidden pending target'); RAISE EXCEPTION 'FAIL: hidden template review'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN INSERT INTO public.reviews(user_id,user_name,template_id,project_id,rating,comment) VALUES(auth.uid(),'Synthetic reviewer','fc600000-0000-4000-8000-000000000001','fc200000-0000-4000-8000-000000000001',5,'Forged double target'); RAISE EXCEPTION 'FAIL: review has two targets'; EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN INSERT INTO public.reviews(user_id,user_name,template_id,rating,comment) VALUES('fc100000-0000-4000-8000-000000000003','Forged reviewer','fc600000-0000-4000-8000-000000000001',5,'Forged author'); RAISE EXCEPTION 'FAIL: review forges author'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 IF public.is_susanoo_admin() THEN RAISE EXCEPTION 'FAIL: user metadata grants staff authority'; END IF;
 IF (SELECT count(*) FROM public.chats)<>1 OR (SELECT count(*) FROM public.messages)<>1 THEN RAISE EXCEPTION 'FAIL: legacy owner visibility or chat isolation'; END IF;
 SELECT * INTO a FROM public.ensure_own_chat('support',null); SELECT * INTO b FROM public.ensure_own_chat('support',null);
 IF a.id<>'fc300000-0000-4000-8000-000000000001' OR a.id<>b.id THEN RAISE EXCEPTION 'FAIL: support idempotency/legacy compatibility'; END IF;
 SELECT * INTO a FROM public.ensure_own_chat('dm','fc100000-0000-4000-8000-000000000002');
 SELECT * INTO b FROM public.ensure_own_chat('dm','fc100000-0000-4000-8000-000000000002');
 IF a.id<>b.id OR a.user_id<>auth.uid() OR cardinality(a.participants)<>2 THEN RAISE EXCEPTION 'FAIL: DM contract'; END IF;
 INSERT INTO public.likes(user_id,project_id) VALUES(auth.uid(),'fc200000-0000-4000-8000-000000000001') RETURNING project_id INTO v;
 IF v<>'fc200000-0000-4000-8000-000000000001' THEN RAISE EXCEPTION 'FAIL: own like confirmation'; END IF;
 BEGIN INSERT INTO public.likes(user_id,project_id) VALUES(auth.uid(),'fc200000-0000-4000-8000-000000000001') RETURNING id INTO v; RAISE EXCEPTION 'FAIL: hidden like id readable'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 INSERT INTO public.likes(user_id,template_id) VALUES(auth.uid(),'fc600000-0000-4000-8000-000000000001');
 IF (SELECT count(project_id)+count(template_id) FROM public.likes)<>2 THEN RAISE EXCEPTION 'FAIL: separate project and template favorites'; END IF;
 IF (SELECT count(id) FROM public.notifications)<>2 THEN RAISE EXCEPTION 'FAIL: private/broadcast notification visibility'; END IF;
 UPDATE public.notifications SET read=true WHERE id='fc500000-0000-4000-8000-000000000001';
 BEGIN UPDATE public.notifications SET title='Forged'; RAISE EXCEPTION 'FAIL: notification title mutable'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN UPDATE public.notifications SET read=true WHERE id='fc500000-0000-4000-8000-000000000003'; IF FOUND THEN RAISE EXCEPTION 'FAIL: broadcast read mutated'; END IF; END;
 INSERT INTO public.messages(chat_id,user_id,content,sender_name) VALUES(a.id,auth.uid(),'Own synthetic message','Client');
 BEGIN INSERT INTO public.messages(chat_id,user_id,content) VALUES(a.id,'fc100000-0000-4000-8000-000000000004','Forged'); RAISE EXCEPTION 'FAIL: forged sender'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN INSERT INTO public.messages(chat_id,user_id,content) VALUES('fc300000-0000-4000-8000-000000000002',auth.uid(),'Cross chat'); RAISE EXCEPTION 'FAIL: cross-chat write'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN UPDATE public.messages SET project_id='fc200000-0000-4000-8000-000000000002'; RAISE EXCEPTION 'FAIL: context moved'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN DELETE FROM public.messages; RAISE EXCEPTION 'FAIL: direct message deletion bypasses object cleanup'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.reserve_chat_attachment(auth.uid(),'fc400000-0000-4000-8000-000000000001',gen_random_uuid(),'path','image/png',20,'image.png'); RAISE EXCEPTION 'FAIL: client called privileged reservation'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $client$;
RESET ROLE;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','fc100000-0000-4000-8000-000000000003',true);
SELECT set_config('request.jwt.claims','{"sub":"fc100000-0000-4000-8000-000000000003","role":"authenticated"}',true);
DO $third$ BEGIN
 IF EXISTS(SELECT 1 FROM public.messages WHERE chat_id='fc300000-0000-4000-8000-000000000001') THEN RAISE EXCEPTION 'FAIL: third reads another support'; END IF;
 IF EXISTS(SELECT 1 FROM public.likes) THEN RAISE EXCEPTION 'FAIL: third reads favorites'; END IF;
 IF public.can_read_susanoo_context(null,'fc200000-0000-4000-8000-000000000001') THEN RAISE EXCEPTION 'FAIL: gallery visibility grants work/chat membership'; END IF;
 BEGIN PERFORM public.ensure_own_chat('dm','fc100000-0000-4000-8000-000000000001'); RAISE EXCEPTION 'FAIL: unauthorized client recipient'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $third$;
RESET ROLE;

SET LOCAL ROLE service_role;
INSERT INTO public.marketplace_seller_authorizations(user_id,granted_by,updated_by) VALUES('fc100000-0000-4000-8000-000000000002','fc100000-0000-4000-8000-000000000004','fc100000-0000-4000-8000-000000000004');
SELECT public.reserve_chat_attachment('fc100000-0000-4000-8000-000000000001','fc400000-0000-4000-8000-000000000001','fc700000-0000-4000-8000-000000000001','chat/synthetic/image.png','image/png',20,'image.png');
SELECT public.reserve_chat_attachment('fc100000-0000-4000-8000-000000000001','fc400000-0000-4000-8000-000000000001','fc700000-0000-4000-8000-000000000001','chat/synthetic/retry.png','image/png',20,'image.png');
DO $quota$ BEGIN
 IF (SELECT count(*) FROM public.p0c83_attachment_upload_reservations)<>1 OR (SELECT count(*) FROM public.chat_attachment_upload_events)<>1 THEN RAISE EXCEPTION 'FAIL: upload idempotency'; END IF;
END $quota$;
INSERT INTO public.message_attachments(message_id,uploader_id,storage_path,mime_type,size_bytes) VALUES('fc400000-0000-4000-8000-000000000001','fc100000-0000-4000-8000-000000000001','chat/synthetic/image.png','image/png',20);
INSERT INTO storage.objects(bucket_id,name) VALUES
 ('susanoo_public_assets','covers/fc100000-0000-4000-8000-000000000002/cover.png'),
 ('project_files_private','fc200000-0000-4000-8000-000000000001/index.html'),
 ('chat_attachments_v2','chat/synthetic/image.png'),
 ('chat_attachments','legacy-synthetic.png');
RESET ROLE;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','fc100000-0000-4000-8000-000000000002',true);
SELECT set_config('request.jwt.claims','{"sub":"fc100000-0000-4000-8000-000000000002","role":"authenticated","user_metadata":{"is_admin":true}}',true);
DO $developer$ BEGIN
 IF public.is_susanoo_admin() OR NOT public.is_marketplace_seller_authorized() THEN RAISE EXCEPTION 'FAIL: trusted grant boundary'; END IF;
 INSERT INTO public.marketplace_templates(dev_id,name,category,demo_url,delivery_type,price,specifications,installments)
 VALUES(auth.uid(),'New synthetic','Test','https://example.invalid','github',22.50,'[{"label":"Stack","val":"Next.js"}]',3);
 BEGIN UPDATE public.marketplace_templates SET status='approved'; RAISE EXCEPTION 'FAIL: seller self-approval'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN UPDATE public.marketplace_templates SET dev_id='fc100000-0000-4000-8000-000000000003'; RAISE EXCEPTION 'FAIL: seller changes owner'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 IF (SELECT count(*) FROM storage.objects WHERE bucket_id='project_files_private')<>1 THEN RAISE EXCEPTION 'FAIL: assigned source read'; END IF;
 INSERT INTO storage.objects(bucket_id,name) VALUES('marketplace-deliveries',auth.uid()::text||'/synthetic.zip');
 BEGIN INSERT INTO storage.objects(bucket_id,name) VALUES('marketplace-deliveries','fc100000-0000-4000-8000-000000000003/forged.zip'); RAISE EXCEPTION 'FAIL: cross-owner delivery upload'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 IF EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id IN ('chat_attachments','chat_attachments_v2')) THEN RAISE EXCEPTION 'FAIL: raw private chat objects exposed'; END IF;
END $developer$;
RESET ROLE;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','fc100000-0000-4000-8000-000000000001',true);
SELECT set_config('request.jwt.claims','{"sub":"fc100000-0000-4000-8000-000000000001","role":"authenticated"}',true);
DO $attachment_owner$ BEGIN
 IF (SELECT count(*) FROM public.message_attachments)<>1 THEN RAISE EXCEPTION 'FAIL: own attachment metadata'; END IF;
 IF (SELECT count(*) FROM storage.objects WHERE bucket_id='project_files_private')<>1 THEN RAISE EXCEPTION 'FAIL: client cannot read own source'; END IF;
 BEGIN INSERT INTO storage.objects(bucket_id,name) VALUES('project_files_private','fc200000-0000-4000-8000-000000000001/forged.html'); RAISE EXCEPTION 'FAIL: client writes privileged source'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $attachment_owner$;
RESET ROLE;

SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claim.sub','',true);
SELECT set_config('request.jwt.claims','{"role":"anon"}',true);
DO $anonymous$ BEGIN
 BEGIN PERFORM id FROM public.messages; RAISE EXCEPTION 'FAIL: anonymous message read'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 IF (SELECT count(*) FROM storage.objects WHERE bucket_id='susanoo_public_assets')<>1 THEN RAISE EXCEPTION 'FAIL: public cover compatibility'; END IF;
 IF EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id IN ('project_files_private','chat_attachments_v2','chat_attachments','marketplace-deliveries')) THEN RAISE EXCEPTION 'FAIL: anonymous private object access'; END IF;
END $anonymous$;
RESET ROLE;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','fc100000-0000-4000-8000-000000000004',true);
SELECT set_config('request.jwt.claims','{"sub":"fc100000-0000-4000-8000-000000000004","role":"authenticated","app_metadata":{"is_admin":true}}',true);
DO $staff$ BEGIN
 IF NOT public.is_susanoo_admin() OR (SELECT count(*) FROM public.chats)<3 THEN RAISE EXCEPTION 'FAIL: trusted staff chat access'; END IF;
 IF (SELECT count(*) FROM storage.objects WHERE bucket_id='chat_attachments')<>1 THEN RAISE EXCEPTION 'FAIL: legacy orphan staff review access'; END IF;
END $staff$;
RESET ROLE;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','fc100000-0000-4000-8000-000000000003',true);
SELECT set_config('request.jwt.claims','{"sub":"fc100000-0000-4000-8000-000000000003","role":"authenticated"}',true);
DO $leave_denied$ BEGIN
 IF public.leave_chat('fc300000-0000-4000-8000-000000000001') THEN RAISE EXCEPTION 'FAIL: third party can leave/delete another owner chat'; END IF;
 BEGIN PERFORM public.p0c84_claim_attachment_cleanup(1); RAISE EXCEPTION 'FAIL: ordinary user claims cleanup'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $leave_denied$;
RESET ROLE;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','fc100000-0000-4000-8000-000000000001',true);
SELECT set_config('request.jwt.claims','{"sub":"fc100000-0000-4000-8000-000000000001","role":"authenticated"}',true);
DO $own_leave$ DECLARE v_dm uuid; BEGIN
 SELECT id INTO v_dm FROM public.chats WHERE type='dm' AND user_id=auth.uid();
 IF v_dm IS NULL OR NOT public.leave_chat(v_dm) THEN RAISE EXCEPTION 'FAIL: own DM leave'; END IF;
 IF EXISTS(SELECT 1 FROM public.chats WHERE id=v_dm) THEN RAISE EXCEPTION 'FAIL: DM owner retains access after leaving'; END IF;
 IF NOT public.leave_chat('fc300000-0000-4000-8000-000000000001') THEN RAISE EXCEPTION 'FAIL: own support close'; END IF;
 IF EXISTS(SELECT 1 FROM public.messages WHERE id='fc400000-0000-4000-8000-000000000001') THEN RAISE EXCEPTION 'FAIL: support messages not removed'; END IF;
END $own_leave$;
RESET ROLE;

SET LOCAL ROLE service_role;
DO $cleanup_lease$ DECLARE v_row public.p0c83_attachment_orphan_cleanup; BEGIN
 IF (SELECT count(*) FROM public.p0c83_attachment_orphan_cleanup)<>1 THEN RAISE EXCEPTION 'FAIL: support close did not queue the private object exactly once'; END IF;
 BEGIN PERFORM public.p0c84_claim_attachment_cleanup(0); RAISE EXCEPTION 'FAIL: invalid cleanup batch'; EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'INVALID_BATCH_SIZE' THEN RAISE; END IF; END;
 SELECT * INTO v_row FROM public.p0c84_claim_attachment_cleanup(1);
 IF v_row.state<>'PROCESSING' OR v_row.retry_count<>1 THEN RAISE EXCEPTION 'FAIL: cleanup lease state'; END IF;
 IF EXISTS(SELECT 1 FROM public.p0c84_claim_attachment_cleanup(1)) THEN RAISE EXCEPTION 'FAIL: cleanup lease claimed twice'; END IF;
 UPDATE public.p0c83_attachment_orphan_cleanup SET state='FAILED',retry_count=5 WHERE id=v_row.id;
 IF EXISTS(SELECT 1 FROM public.p0c84_claim_attachment_cleanup(1)) THEN RAISE EXCEPTION 'FAIL: exhausted cleanup retried'; END IF;
END $cleanup_lease$;
RESET ROLE;
ROLLBACK;
DO $no_residue$ DECLARE n text; c bigint; BEGIN
 FOREACH n IN ARRAY ARRAY['auth.users','public.profiles','public.projects','public.likes','public.reviews','public.chats','public.messages','public.notifications','public.marketplace_templates','public.marketplace_seller_authorizations','public.message_attachments','public.chat_attachment_upload_events','public.p0c83_attachment_upload_reservations','public.p0c83_attachment_orphan_cleanup','storage.objects'] LOOP
 EXECUTE format('SELECT count(*) FROM %s',n::regclass) INTO c;
 IF c<>0 THEN RAISE EXCEPTION 'FAIL: residual synthetic fixture in %',n; END IF; END LOOP;
END $no_residue$;
SELECT 'PASS: functional SQL suite; every synthetic fixture rolled back.';
