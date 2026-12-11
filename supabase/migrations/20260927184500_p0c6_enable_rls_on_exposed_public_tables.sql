-- P0-C6 local RLS remediation. Requires P0-C2 and Commerce Phase 1A migrations first.
-- This file is prepared locally only and has not been applied to the linked project.

do $$
declare t text;
begin
  foreach t in array array['tasks','timeline_steps','chats','messages','likes','cart_items','notifications','marketplace_templates','marketplace_purchases'] loop
    if to_regclass(format('public.%I', t)) is null then
      raise exception 'P0-C6 preflight failed: public.% is missing', t;
    end if;
  end loop;
  if to_regclass('public.public_profiles') is null then
    raise exception 'P0-C6 preflight failed: public.public_profiles is missing';
  end if;
end $$;

-- Preserve the exact existing admin model: app_metadata.is_admin or the two
-- fixed IDs in src/lib/admin/access.ts. Do not use profiles.role as admin.
create or replace function public.is_susanoo_admin()
returns boolean language sql stable security invoker set search_path = '' as $$
  select coalesce((select auth.jwt())->'app_metadata'->>'is_admin', 'false') = 'true'
    or (select auth.uid()) = any(array[
      'f981bed8-1965-478b-84d1-c7de041731dc'::uuid,
      '9f285817-8dfd-48da-a797-c6caeda9906b'::uuid
    ]);
$$;
revoke all on function public.is_susanoo_admin() from public, anon;
grant execute on function public.is_susanoo_admin() to authenticated;

alter table public.tasks enable row level security;
alter table public.timeline_steps enable row level security;
alter table public.chats enable row level security;
alter table public.messages enable row level security;
alter table public.likes enable row level security;
alter table public.notifications enable row level security;
-- These three tables already have final policies/grants in the commerce migration.
alter table public.marketplace_templates enable row level security;
alter table public.marketplace_purchases enable row level security;
alter table public.cart_items enable row level security;

-- Remove every legacy policy on the tables defined here; permissive policies OR together.
do $$
declare p record;
begin
  for p in select schemaname, tablename, policyname from pg_policies
    where schemaname='public' and tablename in ('tasks','timeline_steps','chats','messages','likes','notifications')
  loop
    execute format('drop policy %I on %I.%I', p.policyname, p.schemaname, p.tablename);
  end loop;
end $$;

revoke all privileges on table public.tasks from public, anon, authenticated;
grant select on table public.tasks to authenticated;
grant insert (title, description, status, assignee, project_id) on table public.tasks to authenticated;
grant update (status) on table public.tasks to authenticated;
grant delete on table public.tasks to authenticated;

revoke all privileges on table public.timeline_steps from public, anon, authenticated;
grant select on table public.timeline_steps to authenticated;
grant insert (project_id,title,description,date,status,photo_url,order_index) on table public.timeline_steps to authenticated;
grant update (title,description,date,status,photo_url,order_index) on table public.timeline_steps to authenticated;
grant delete on table public.timeline_steps to authenticated;

revoke all privileges on table public.chats from public, anon, authenticated;
grant select on table public.chats to authenticated;
grant insert (name,type,user_id,participants) on table public.chats to authenticated;
grant update (name) on table public.chats to authenticated;
grant delete on table public.chats to authenticated;

revoke all privileges on table public.messages from public, anon, authenticated;
grant select on table public.messages to authenticated;
grant insert (project_id,chat_id,user_id,content,sender_name) on table public.messages to authenticated;
grant update (content) on table public.messages to authenticated;
grant delete on table public.messages to authenticated;

revoke all privileges on table public.likes from public, anon, authenticated;
grant select (user_id,project_id) on table public.likes to authenticated;
grant insert (user_id,project_id) on table public.likes to authenticated;
grant delete on table public.likes to authenticated;

revoke all privileges on table public.notifications from public, anon, authenticated;
grant select on table public.notifications to authenticated;
grant insert (title,content,type,read,user_id) on table public.notifications to authenticated;
grant update (read) on table public.notifications to authenticated;
grant delete on table public.notifications to authenticated;

-- Child records require explicit project ownership/assignment, never mere
-- SELECT visibility of a public gallery project.
create policy p0c6_tasks_select on public.tasks for select to authenticated using (
  (select public.is_susanoo_admin()) or (project_id is not null and exists (
    select 1 from public.projects p where p.id=tasks.project_id
      and (p.client_id=(select auth.uid()) or p.developer_id=(select auth.uid()))
  ))
);
create policy p0c6_tasks_admin_insert on public.tasks for insert to authenticated
  with check ((select public.is_susanoo_admin()));
create policy p0c6_tasks_admin_update on public.tasks for update to authenticated
  using ((select public.is_susanoo_admin())) with check ((select public.is_susanoo_admin()));
create policy p0c6_tasks_admin_delete on public.tasks for delete to authenticated
  using ((select public.is_susanoo_admin()));

create policy p0c6_timeline_select on public.timeline_steps for select to authenticated using (
  (select public.is_susanoo_admin()) or exists (
    select 1 from public.projects p where p.id=timeline_steps.project_id
      and (p.client_id=(select auth.uid()) or p.developer_id=(select auth.uid()))
  )
);
create policy p0c6_timeline_admin_insert on public.timeline_steps for insert to authenticated
  with check ((select public.is_susanoo_admin()));
create policy p0c6_timeline_admin_update on public.timeline_steps for update to authenticated
  using ((select public.is_susanoo_admin())) with check ((select public.is_susanoo_admin()));
create policy p0c6_timeline_admin_delete on public.timeline_steps for delete to authenticated
  using ((select public.is_susanoo_admin()));

-- Membership comes from the app's participants array plus the support owner
-- user_id. Client INSERT is restricted to caller-owned support or a DM with one
-- existing developer. Direct client UPDATE of participants is never granted.
create policy p0c6_chats_select on public.chats for select to authenticated using (
  (select public.is_susanoo_admin()) or (type='support' and user_id=(select auth.uid()))
  or coalesce(participants,'{}'::uuid[]) @> array[(select auth.uid())]::uuid[]
);
create policy p0c6_chats_insert on public.chats for insert to authenticated with check (
  (type='support' and user_id=(select auth.uid()) and participants=array[(select auth.uid())]::uuid[])
  or (type='dm' and user_id=(select auth.uid()) and cardinality(participants)=2
      and (select auth.uid())=any(participants)
      and exists (select 1 from public.public_profiles pp where pp.id=any(participants)
        and pp.id<>(select auth.uid()) and pp.role='developer'))
  or (type='group' and (select public.is_susanoo_admin()))
);
create policy p0c6_chats_admin_update on public.chats for update to authenticated
  using ((select public.is_susanoo_admin())) with check ((select public.is_susanoo_admin()));
create policy p0c6_chats_delete on public.chats for delete to authenticated using (
  (type='support' and user_id=(select auth.uid())) or (select public.is_susanoo_admin())
);

-- Message rows contain chat text and must be protected alongside chats.
create policy p0c6_messages_select on public.messages for select to authenticated using (
  (select public.is_susanoo_admin())
  or exists (select 1 from public.chats c where c.id=messages.chat_id
    and ((c.type='support' and c.user_id=(select auth.uid())) or coalesce(c.participants,'{}'::uuid[]) @> array[(select auth.uid())]::uuid[]))
  or exists (select 1 from public.projects p where p.id=messages.project_id
    and (p.client_id=(select auth.uid()) or p.developer_id=(select auth.uid())))
);
create policy p0c6_messages_insert on public.messages for insert to authenticated with check (
  user_id=(select auth.uid()) and (
    (select public.is_susanoo_admin())
    or exists (select 1 from public.chats c where c.id=messages.chat_id
      and ((c.type='support' and c.user_id=(select auth.uid())) or coalesce(c.participants,'{}'::uuid[]) @> array[(select auth.uid())]::uuid[]))
    or exists (select 1 from public.projects p where p.id=messages.project_id
      and (p.client_id=(select auth.uid()) or p.developer_id=(select auth.uid())))
  )
);
create policy p0c6_messages_admin_update on public.messages for update to authenticated
  using ((select public.is_susanoo_admin())) with check ((select public.is_susanoo_admin()));
create policy p0c6_messages_author_update on public.messages for update to authenticated
  using (user_id=(select auth.uid()) and (
    exists (select 1 from public.chats c where c.id=messages.chat_id
      and ((c.type='support' and c.user_id=(select auth.uid())) or coalesce(c.participants,'{}'::uuid[]) @> array[(select auth.uid())]::uuid[]))
    or exists (select 1 from public.projects p where p.id=messages.project_id
      and (p.client_id=(select auth.uid()) or p.developer_id=(select auth.uid())))
  )) with check (user_id=(select auth.uid()));
create policy p0c6_messages_delete on public.messages for delete to authenticated using (
  (select public.is_susanoo_admin())
  or (user_id=(select auth.uid()) and (
    exists (select 1 from public.chats c where c.id=messages.chat_id
      and ((c.type='support' and c.user_id=(select auth.uid())) or coalesce(c.participants,'{}'::uuid[]) @> array[(select auth.uid())]::uuid[]))
    or exists (select 1 from public.projects p where p.id=messages.project_id
      and (p.client_id=(select auth.uid()) or p.developer_id=(select auth.uid())))
  ))
);

-- SECURITY DEFINER is needed only to atomically remove the caller from a chat
-- while denying direct membership-array UPDATE. It takes no user_id argument.
create or replace function public.leave_chat(p_chat_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  caller_id uuid := auth.uid();
  changed integer;
begin
  if caller_id is null or p_chat_id is null then return false; end if;

  if exists (select 1 from public.chats c where c.id=p_chat_id
      and c.type='support' and c.user_id=caller_id) then
    delete from public.messages m where m.chat_id=p_chat_id;
    delete from public.chats c where c.id=p_chat_id
      and c.type='support' and c.user_id=caller_id;
    get diagnostics changed = row_count;
    return changed=1;
  end if;

  update public.chats c
  set participants=array_remove(coalesce(c.participants,'{}'::uuid[]),caller_id)
  where c.id=p_chat_id and c.type in ('dm','support')
    and coalesce(c.participants,'{}'::uuid[]) @> array[caller_id];
  get diagnostics changed = row_count;
  return changed=1;
end;
$$;
revoke all on function public.leave_chat(uuid) from public, anon, authenticated;
grant execute on function public.leave_chat(uuid) to authenticated;

create policy p0c6_likes_select_own on public.likes for select to authenticated
  using (user_id=(select auth.uid()));
create policy p0c6_likes_insert_own on public.likes for insert to authenticated
  with check (user_id=(select auth.uid()));
create policy p0c6_likes_delete_own on public.likes for delete to authenticated
  using (user_id=(select auth.uid()));

-- Global read state is shared on a row: users may read broadcasts but may only
-- mark their own personal notifications as read.
create policy p0c6_notifications_select on public.notifications for select to authenticated using (
  user_id is null or user_id=(select auth.uid()) or (select public.is_susanoo_admin())
);
create policy p0c6_notifications_admin_insert on public.notifications for insert to authenticated
  with check ((select public.is_susanoo_admin()));
create policy p0c6_notifications_owner_update on public.notifications for update to authenticated
  using (user_id=(select auth.uid()) and user_id is not null)
  with check (user_id=(select auth.uid()) and user_id is not null);
create policy p0c6_notifications_admin_update on public.notifications for update to authenticated
  using ((select public.is_susanoo_admin())) with check ((select public.is_susanoo_admin()));
create policy p0c6_notifications_admin_delete on public.notifications for delete to authenticated
  using ((select public.is_susanoo_admin()));

create index if not exists tasks_project_id_p0c6_idx on public.tasks(project_id);
create index if not exists timeline_steps_project_id_p0c6_idx on public.timeline_steps(project_id);
create index if not exists chats_user_id_p0c6_idx on public.chats(user_id);
create index if not exists chats_participants_p0c6_idx on public.chats using gin(participants);
create index if not exists messages_chat_id_p0c6_idx on public.messages(chat_id);
create index if not exists messages_project_id_p0c6_idx on public.messages(project_id);
create index if not exists messages_user_id_p0c6_idx on public.messages(user_id);
create index if not exists notifications_user_id_p0c6_idx on public.notifications(user_id);

-- Match the application's postgres_changes subscriptions. Every added table
-- has RLS enabled above; publication membership does not bypass those policies.
do $$
declare table_name text;
begin
  foreach table_name in array array['notifications','projects','timeline_steps'] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname='supabase_realtime' and schemaname='public' and tablename=table_name
    ) then
      execute format('alter publication supabase_realtime add table public.%I', table_name);
    end if;
  end loop;
end;
$$;
