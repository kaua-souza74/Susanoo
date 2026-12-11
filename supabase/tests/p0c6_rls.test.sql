-- Local pgTAP matrix for P0-C6. Requires the baseline schema and migrations through P0-C6.
begin;
select no_plan();

insert into auth.users (id,aud,role,email,encrypted_password,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
values
 ('a0000000-0000-4000-8000-000000000001','authenticated','authenticated','p0c6-client-a@example.invalid','','{}','{"role":"client"}',now(),now()),
 ('a0000000-0000-4000-8000-000000000002','authenticated','authenticated','p0c6-client-b@example.invalid','','{}','{"role":"client"}',now(),now()),
 ('a0000000-0000-4000-8000-000000000003','authenticated','authenticated','p0c6-dev-a@example.invalid','','{}','{"role":"developer"}',now(),now()),
 ('a0000000-0000-4000-8000-000000000004','authenticated','authenticated','p0c6-dev-b@example.invalid','','{}','{"role":"developer"}',now(),now()),
 ('a0000000-0000-4000-8000-000000000005','authenticated','authenticated','p0c6-admin@example.invalid','','{"is_admin":true}','{"role":"client"}',now(),now());
update public.profiles set role='developer'
where id in ('a0000000-0000-4000-8000-000000000003','a0000000-0000-4000-8000-000000000004');

insert into public.projects (id,name,client_id,developer_id,show_in_gallery) values
 ('b0000000-0000-4000-8000-000000000001','P0C6 gallery A','a0000000-0000-4000-8000-000000000001','a0000000-0000-4000-8000-000000000003',true),
 ('b0000000-0000-4000-8000-000000000002','P0C6 private B','a0000000-0000-4000-8000-000000000002','a0000000-0000-4000-8000-000000000004',false);
insert into public.tasks (id,title,project_id) values
 ('c0000000-0000-4000-8000-000000000001','Task A','b0000000-0000-4000-8000-000000000001'),
 ('c0000000-0000-4000-8000-000000000002','Task B','b0000000-0000-4000-8000-000000000002'),
 ('c0000000-0000-4000-8000-000000000003','Unassigned',null);
insert into public.timeline_steps (id,project_id,title) values
 ('d0000000-0000-4000-8000-000000000001','b0000000-0000-4000-8000-000000000001','Timeline A'),
 ('d0000000-0000-4000-8000-000000000002','b0000000-0000-4000-8000-000000000002','Timeline B');
insert into public.likes (id,user_id,project_id) values
 ('e0000000-0000-4000-8000-000000000001','a0000000-0000-4000-8000-000000000001','b0000000-0000-4000-8000-000000000001'),
 ('e0000000-0000-4000-8000-000000000002','a0000000-0000-4000-8000-000000000002','b0000000-0000-4000-8000-000000000002');
insert into public.cart_items (id,user_id,project_id) values
 ('f0000000-0000-4000-8000-000000000001','a0000000-0000-4000-8000-000000000001','b0000000-0000-4000-8000-000000000001'),
 ('f0000000-0000-4000-8000-000000000002','a0000000-0000-4000-8000-000000000002','b0000000-0000-4000-8000-000000000002');
insert into public.chats (id,name,type,user_id,participants) values
 ('10000000-0000-4000-8000-000000000001','DM A','dm','a0000000-0000-4000-8000-000000000001',array['a0000000-0000-4000-8000-000000000001','a0000000-0000-4000-8000-000000000003']::uuid[]),
 ('10000000-0000-4000-8000-000000000002','DM B','dm','a0000000-0000-4000-8000-000000000002',array['a0000000-0000-4000-8000-000000000002','a0000000-0000-4000-8000-000000000004']::uuid[]),
 ('10000000-0000-4000-8000-000000000003','Support A','support','a0000000-0000-4000-8000-000000000001',array['a0000000-0000-4000-8000-000000000001']::uuid[]);
insert into public.messages (id,chat_id,user_id,content) values
 ('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','a0000000-0000-4000-8000-000000000001','A private message'),
 ('20000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000002','a0000000-0000-4000-8000-000000000002','B private message');
insert into public.notifications (id,title,content,read,user_id) values
 ('30000000-0000-4000-8000-000000000001','Personal A','Only A',false,'a0000000-0000-4000-8000-000000000001'),
 ('30000000-0000-4000-8000-000000000002','Personal B','Only B',false,'a0000000-0000-4000-8000-000000000002'),
 ('30000000-0000-4000-8000-000000000003','Broadcast','Shared',false,null);
insert into public.marketplace_templates (id,dev_id,name,description,category,demo_url,delivery_type,github_url,price,status) values
 ('40000000-0000-4000-8000-000000000001','a0000000-0000-4000-8000-000000000003','Approved','Catalog','SaaS','https://example.invalid/demo','github','https://example.invalid/repo',10,'approved'),
 ('40000000-0000-4000-8000-000000000002','a0000000-0000-4000-8000-000000000003','Draft A','Private','SaaS','https://example.invalid/draft','github','https://example.invalid/private',20,'pending'),
 ('40000000-0000-4000-8000-000000000003','a0000000-0000-4000-8000-000000000004','Draft B','Private','SaaS','https://example.invalid/draft-b','github','https://example.invalid/private-b',30,'pending');
insert into public.marketplace_purchases (id,template_id,buyer_id,dev_id,price_paid,platform_fee,dev_revenue,status)
values ('50000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000001',
 'a0000000-0000-4000-8000-000000000001','a0000000-0000-4000-8000-000000000003',10,1,9,'pending');

set local role anon;
select set_config('request.jwt.claim.sub','',true);
select set_config('request.jwt.claims','{"role":"anon","app_metadata":{}}',true);
select is((select count(*)::int from public.marketplace_templates where id='40000000-0000-4000-8000-000000000001'),1,'anon sees approved catalog row');
select is((select count(*)::int from public.marketplace_templates where status='pending'),0,'anon cannot see drafts');
select ok(not has_column_privilege('anon','public.marketplace_templates','github_url','select'),'anon cannot read github_url');
select ok(not has_column_privilege('anon','public.marketplace_templates','zip_url','select'),'anon cannot read zip_url');
select throws_ok($$select * from public.marketplace_purchases$$,'42501',NULL,'anon cannot read purchases');
select throws_ok($$insert into public.marketplace_purchases(template_id,buyer_id,dev_id,price_paid,platform_fee,dev_revenue,status) values ('40000000-0000-4000-8000-000000000001','a0000000-0000-4000-8000-000000000001','a0000000-0000-4000-8000-000000000003',10,1,9,'pending')$$,'42501',NULL,'anon cannot insert purchases');
select throws_ok($$select * from public.likes$$,'42501',NULL,'anon has no likes access');
select throws_ok($$select * from public.cart_items$$,'42501',NULL,'anon has no cart access');
reset role;

select set_config('request.jwt.claim.sub','a0000000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claims','{"role":"authenticated","sub":"a0000000-0000-4000-8000-000000000001","app_metadata":{}}',true);
set local role authenticated;
select is((select count(*)::int from public.tasks where project_id='b0000000-0000-4000-8000-000000000001'),1,'client A reads own task');
select is((select count(*)::int from public.tasks where project_id='b0000000-0000-4000-8000-000000000002'),0,'client A cannot read B task even though gallery is public');
select is((select count(*)::int from public.tasks where project_id is null),0,'client A cannot read unassigned task');
select throws_ok($$insert into public.tasks(title,project_id) values ('forbidden','b0000000-0000-4000-8000-000000000001')$$,'42501',NULL,'client cannot create task');
with changed as (update public.tasks set status='done' where id='c0000000-0000-4000-8000-000000000001' returning id)
select is((select count(*)::int from changed),0,'client cannot update task');
select is((select count(*)::int from public.timeline_steps where project_id='b0000000-0000-4000-8000-000000000001'),1,'client A reads own timeline');
select is((select count(*)::int from public.timeline_steps where project_id='b0000000-0000-4000-8000-000000000002'),0,'client A cannot read B timeline');
select throws_ok($$insert into public.timeline_steps(project_id,title) values ('b0000000-0000-4000-8000-000000000001','forbidden')$$,'42501',NULL,'client cannot create timeline step');
select is((select count(project_id)::int from public.likes where project_id='b0000000-0000-4000-8000-000000000001'),1,'client A reads own like');
select is((select count(project_id)::int from public.likes where user_id='a0000000-0000-4000-8000-000000000002'),0,'client A cannot read B like');
select lives_ok($$insert into public.likes(user_id,project_id) values ('a0000000-0000-4000-8000-000000000001','b0000000-0000-4000-8000-000000000002')$$,'client A inserts own like');
select throws_ok($$insert into public.likes(user_id,project_id) values ('a0000000-0000-4000-8000-000000000002','b0000000-0000-4000-8000-000000000001')$$,'42501',NULL,'client A cannot forge B like');
select lives_ok($$delete from public.likes where user_id='a0000000-0000-4000-8000-000000000001' and project_id='b0000000-0000-4000-8000-000000000001'$$,'client A deletes own like');
with changed as (delete from public.likes where user_id='a0000000-0000-4000-8000-000000000002' returning project_id)
select is((select count(*)::int from changed),0,'client A cannot delete B like');
select is((select count(*)::int from public.cart_items where project_id='b0000000-0000-4000-8000-000000000001'),1,'client A reads own cart');
select is((select count(*)::int from public.cart_items where user_id='a0000000-0000-4000-8000-000000000002'),0,'client A cannot read B cart');
select lives_ok($$insert into public.cart_items(user_id,project_id) values ('a0000000-0000-4000-8000-000000000001','b0000000-0000-4000-8000-000000000002')$$,'client A inserts own cart row');
select throws_ok($$insert into public.cart_items(user_id,project_id) values ('a0000000-0000-4000-8000-000000000002','b0000000-0000-4000-8000-000000000001')$$,'42501',NULL,'client A cannot forge B cart');
select lives_ok($$delete from public.cart_items where user_id='a0000000-0000-4000-8000-000000000001' and project_id='b0000000-0000-4000-8000-000000000001'$$,'client A deletes own cart row');
with changed as (delete from public.cart_items where user_id='a0000000-0000-4000-8000-000000000002' returning id)
select is((select count(*)::int from changed),0,'client A cannot delete B cart');
select is((select count(*)::int from public.chats where id='10000000-0000-4000-8000-000000000001'),1,'participant reads own chat');
select is((select count(*)::int from public.chats where id='10000000-0000-4000-8000-000000000002'),0,'outsider cannot read B chat');
select is((select count(*)::int from public.messages where id='20000000-0000-4000-8000-000000000001'),1,'participant reads own message');
select is((select count(*)::int from public.messages where id='20000000-0000-4000-8000-000000000002'),0,'outsider cannot read B message');
select lives_ok($$insert into public.messages(chat_id,user_id,content) values ('10000000-0000-4000-8000-000000000001','a0000000-0000-4000-8000-000000000001','own chat')$$,'A can insert in own chat');
select lives_ok($$insert into public.messages(project_id,user_id,content) values ('b0000000-0000-4000-8000-000000000001','a0000000-0000-4000-8000-000000000001','own project')$$,'A can insert in own project');
reset role;
select throws_ok($$insert into public.messages(chat_id,project_id,user_id,content) values ('10000000-0000-4000-8000-000000000001','b0000000-0000-4000-8000-000000000002','a0000000-0000-4000-8000-000000000001','cross context')$$,'23514',NULL,'own chat plus foreign project is blocked by XOR');
select throws_ok($$insert into public.messages(chat_id,project_id,user_id,content) values ('10000000-0000-4000-8000-000000000002','b0000000-0000-4000-8000-000000000001','a0000000-0000-4000-8000-000000000001','cross context')$$,'23514',NULL,'foreign chat plus own project is blocked by XOR');
select throws_ok($$insert into public.messages(chat_id,project_id,user_id,content) values ('10000000-0000-4000-8000-000000000001','b0000000-0000-4000-8000-000000000001','a0000000-0000-4000-8000-000000000001','dual own context')$$,'23514',NULL,'both nonnull are blocked by XOR');
set local role authenticated;
select throws_ok($$insert into public.messages(user_id,content) values ('a0000000-0000-4000-8000-000000000001','unlinked')$$,'42501',NULL,'both null are blocked by policy');
select throws_ok($$insert into public.messages(chat_id,user_id,content) values ('10000000-0000-4000-8000-000000000001','a0000000-0000-4000-8000-000000000002','forged author')$$,'42501',NULL,'forged message user_id is blocked');
select throws_ok($$insert into public.messages(chat_id,user_id,content) values ('10000000-0000-4000-8000-000000000002','a0000000-0000-4000-8000-000000000001','foreign chat')$$,'42501',NULL,'foreign chat_id is blocked');
select throws_ok($$insert into public.messages(project_id,user_id,content) values ('b0000000-0000-4000-8000-000000000002','a0000000-0000-4000-8000-000000000001','foreign project')$$,'42501',NULL,'foreign project_id is blocked');
select throws_ok($$update public.messages set chat_id='10000000-0000-4000-8000-000000000002' where id='20000000-0000-4000-8000-000000000001'$$,'42501',NULL,'chat_id cannot be updated');
select throws_ok($$update public.messages set project_id='b0000000-0000-4000-8000-000000000002' where id='20000000-0000-4000-8000-000000000001'$$,'42501',NULL,'project_id cannot be updated');
select throws_ok($$update public.messages set user_id='a0000000-0000-4000-8000-000000000002' where id='20000000-0000-4000-8000-000000000001'$$,'42501',NULL,'user_id cannot be updated');
select throws_ok($$update public.chats set participants=array['a0000000-0000-4000-8000-000000000001','a0000000-0000-4000-8000-000000000002']::uuid[] where id='10000000-0000-4000-8000-000000000001'$$,'42501',NULL,'participant cannot inject another user');
select is(public.leave_chat('10000000-0000-4000-8000-000000000001'),true,'participant can leave own DM');
select is((select count(*)::int from public.chats where id='10000000-0000-4000-8000-000000000001'),0,'left chat is no longer visible');
select is((select count(*)::int from public.notifications where user_id is null or user_id='a0000000-0000-4000-8000-000000000001'),2,'client reads own and global notifications');
select is((select count(*)::int from public.notifications where id='30000000-0000-4000-8000-000000000002'),0,'client cannot read B notification');
select lives_ok($$update public.notifications set read=true where id='30000000-0000-4000-8000-000000000001'$$,'client updates own notification');
with changed as (update public.notifications set read=true where id='30000000-0000-4000-8000-000000000003' returning id)
select is((select count(*)::int from changed),0,'client cannot alter shared broadcast read state');
select throws_ok($$insert into public.notifications(title,content,user_id) values ('fake','broadcast',null)$$,'42501',NULL,'client cannot create broadcast');

reset role;
select set_config('request.jwt.claim.sub','a0000000-0000-4000-8000-000000000003',true);
select set_config('request.jwt.claims','{"role":"authenticated","sub":"a0000000-0000-4000-8000-000000000003","app_metadata":{}}',true);
set local role authenticated;
select is((select count(*)::int from public.tasks where project_id='b0000000-0000-4000-8000-000000000001'),1,'assigned developer reads task');
select is((select count(*)::int from public.tasks where project_id='b0000000-0000-4000-8000-000000000002'),0,'unassigned developer cannot read task');
select is((select count(*)::int from public.timeline_steps where project_id='b0000000-0000-4000-8000-000000000001'),1,'assigned developer reads timeline');
select is((select count(*)::int from public.timeline_steps where project_id='b0000000-0000-4000-8000-000000000002'),0,'unassigned developer cannot read timeline');
select throws_ok($$insert into public.tasks(title,project_id) values ('dev forbidden','b0000000-0000-4000-8000-000000000001')$$,'42501',NULL,'assigned developer cannot insert tasks');
with changed as (update public.tasks set status='done' where id='c0000000-0000-4000-8000-000000000001' returning id)
select is((select count(*)::int from changed),0,'assigned developer cannot update tasks');
with changed as (delete from public.tasks where id='c0000000-0000-4000-8000-000000000001' returning id)
select is((select count(*)::int from changed),0,'assigned developer cannot delete tasks');
select throws_ok($$insert into public.timeline_steps(project_id,title) values ('b0000000-0000-4000-8000-000000000001','dev forbidden')$$,'42501',NULL,'assigned developer cannot insert timeline');
with changed as (update public.timeline_steps set title='Dev forbidden' where id='d0000000-0000-4000-8000-000000000001' returning id)
select is((select count(*)::int from changed),0,'assigned developer cannot update timeline');
with changed as (delete from public.timeline_steps where id='d0000000-0000-4000-8000-000000000001' returning id)
select is((select count(*)::int from changed),0,'assigned developer cannot delete timeline');
select throws_ok($$update public.likes set project_id='b0000000-0000-4000-8000-000000000002' where user_id='a0000000-0000-4000-8000-000000000003'$$,'42501',NULL,'likes update is not granted');
select throws_ok($$update public.cart_items set project_id='b0000000-0000-4000-8000-000000000002' where user_id='a0000000-0000-4000-8000-000000000003'$$,'42501',NULL,'cart update is not granted');
select throws_ok($$insert into public.notifications(title,content,user_id) values ('fake','for another user','a0000000-0000-4000-8000-000000000004')$$,'42501',NULL,'user cannot forge notification user_id');
select throws_ok($$insert into public.marketplace_templates(dev_id,name,description,category,demo_url,delivery_type,price,status) values ('a0000000-0000-4000-8000-000000000004','Forged','Private','SaaS','https://example.invalid','github',5,'pending')$$,'42501',NULL,'developer cannot forge dev_id');

select is((select count(*)::int from public.marketplace_templates where id='40000000-0000-4000-8000-000000000002'),1,'developer sees own draft');
select is((select count(*)::int from public.marketplace_templates where id='40000000-0000-4000-8000-000000000003'),0,'developer cannot see another developer draft');
select throws_ok($$update public.marketplace_templates set status='approved' where id='40000000-0000-4000-8000-000000000002'$$,'42501',NULL,'developer cannot self-approve');
select throws_ok($$insert into public.marketplace_templates(dev_id,name,description,category,demo_url,delivery_type,price,status) values ('a0000000-0000-4000-8000-000000000003','Auto approved','No','SaaS','https://example.invalid','github',5,'approved')$$,'42501',NULL,'developer cannot self-approve on insert');
with changed as (update public.marketplace_templates set name='other draft edit' where id='40000000-0000-4000-8000-000000000003' returning id)
select is((select count(*)::int from changed),0,'developer cannot edit another template');
select is((select count(*)::int from public.marketplace_purchases where id='50000000-0000-4000-8000-000000000001'),1,'seller reads own purchase');
reset role;

select set_config('request.jwt.claim.sub','a0000000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claims','{"role":"authenticated","sub":"a0000000-0000-4000-8000-000000000001","app_metadata":{}}',true);
set local role authenticated;
select is((select count(*)::int from public.marketplace_purchases where id='50000000-0000-4000-8000-000000000001'),1,'buyer reads own purchase');
select throws_ok($$update public.marketplace_purchases set price_paid=0 where id='50000000-0000-4000-8000-000000000001'$$,'42501',NULL,'buyer cannot modify financial fields');
select throws_ok($$insert into public.marketplace_purchases(template_id,buyer_id,dev_id,price_paid,platform_fee,dev_revenue,status) values ('40000000-0000-4000-8000-000000000001','a0000000-0000-4000-8000-000000000001','a0000000-0000-4000-8000-000000000003',10,1,9,'pending')$$,'42501',NULL,'buyer cannot insert purchase');
select throws_ok($$delete from public.marketplace_purchases where id='50000000-0000-4000-8000-000000000001'$$,'42501',NULL,'buyer cannot delete purchase');
reset role;
select set_config('request.jwt.claim.sub','a0000000-0000-4000-8000-000000000002',true);
select set_config('request.jwt.claims','{"role":"authenticated","sub":"a0000000-0000-4000-8000-000000000002","app_metadata":{}}',true);
set local role authenticated;
select is((select count(*)::int from public.marketplace_purchases where id='50000000-0000-4000-8000-000000000001'),0,'other client cannot read purchase');

reset role;
select set_config('request.jwt.claim.sub','a0000000-0000-4000-8000-000000000005',true);
select set_config('request.jwt.claims','{"role":"authenticated","sub":"a0000000-0000-4000-8000-000000000005","app_metadata":{"is_admin":true}}',true);
set local role authenticated;
select is((select count(*)::int from public.chats),3,'admin can read all remaining chats');
select lives_ok($$insert into public.chats(name,type) values ('P0C6 staff group','group')$$,'admin can create staff group');
select lives_ok($$update public.chats set name='P0C6 renamed group' where name='P0C6 staff group'$$,'admin can rename staff group');
select lives_ok($$delete from public.chats where name='P0C6 renamed group'$$,'admin can delete staff group');
select lives_ok($$insert into public.messages(chat_id,user_id,content) values ('10000000-0000-4000-8000-000000000002','a0000000-0000-4000-8000-000000000005','admin message')$$,'admin can send message in support or DM channel');
select lives_ok($$insert into public.tasks(title) values ('admin task')$$,'admin inserts task');
select lives_ok($$update public.tasks set status='done' where id='c0000000-0000-4000-8000-000000000003'$$,'admin updates task');
select lives_ok($$delete from public.tasks where id='c0000000-0000-4000-8000-000000000003'$$,'admin deletes task');
select lives_ok($$insert into public.timeline_steps(project_id,title) values ('b0000000-0000-4000-8000-000000000002','admin timeline')$$,'admin inserts timeline');
select lives_ok($$update public.timeline_steps set title='Admin edit' where id='d0000000-0000-4000-8000-000000000002'$$,'admin updates timeline');
select lives_ok($$delete from public.timeline_steps where id='d0000000-0000-4000-8000-000000000002'$$,'admin deletes timeline');
select lives_ok($$insert into public.notifications(title,content,user_id) values ('admin broadcast','authorized',null)$$,'admin creates broadcast');
select lives_ok($$update public.notifications set read=true where id='30000000-0000-4000-8000-000000000003'$$,'admin updates broadcast');
select lives_ok($$delete from public.notifications where id='30000000-0000-4000-8000-000000000003'$$,'admin deletes broadcast');
select * from finish();
rollback;
