-- P0-C7.1: make every message belong to exactly one authorized context.
-- Fail closed instead of rewriting legacy rows without a reviewed data migration.
do $$
begin
  if exists (
    select 1 from public.messages
    where (chat_id is null and project_id is null)
       or (chat_id is not null and project_id is not null)
  ) then
    raise exception 'LEGACY DATA MIGRATION REQUIRED: messages has zero or two context IDs';
  end if;
end $$;

alter table public.messages
  add constraint messages_exactly_one_context_p0c71
  check ((chat_id is not null) <> (project_id is not null)) not valid;
alter table public.messages validate constraint messages_exactly_one_context_p0c71;

-- Reset the P0-C6 message policies so no permissive policy can OR with these.
drop policy if exists p0c6_messages_select on public.messages;
drop policy if exists p0c6_messages_insert on public.messages;
drop policy if exists p0c6_messages_admin_update on public.messages;
drop policy if exists p0c6_messages_author_update on public.messages;
drop policy if exists p0c6_messages_delete on public.messages;

do $$
declare p record;
begin
  for p in select policyname from pg_policies
    where schemaname='public' and tablename='messages'
      and policyname not in (
        'p0c71_messages_admin_select','p0c71_messages_chat_select','p0c71_messages_project_select',
        'p0c71_messages_admin_insert','p0c71_messages_chat_insert','p0c71_messages_project_insert',
        'p0c71_messages_admin_update','p0c71_messages_author_chat_update','p0c71_messages_author_project_update',
        'p0c71_messages_admin_delete','p0c71_messages_author_chat_delete','p0c71_messages_author_project_delete'
      )
  loop
    execute format('drop policy %I on public.messages', p.policyname);
  end loop;
end $$;

create policy p0c71_messages_admin_select on public.messages for select to authenticated
  using ((select public.is_susanoo_admin()));
create policy p0c71_messages_chat_select on public.messages for select to authenticated
  using (chat_id is not null and project_id is null and exists (
    select 1 from public.chats c where c.id=messages.chat_id
      and ((c.type='support' and c.user_id=(select auth.uid()))
        or coalesce(c.participants,'{}'::uuid[]) @> array[(select auth.uid())]::uuid[])
  ));
create policy p0c71_messages_project_select on public.messages for select to authenticated
  using (chat_id is null and project_id is not null and exists (
    select 1 from public.projects p where p.id=messages.project_id
      and (p.client_id=(select auth.uid()) or p.developer_id=(select auth.uid()))
  ));

create policy p0c71_messages_admin_insert on public.messages for insert to authenticated
  with check (user_id=(select auth.uid()) and (select public.is_susanoo_admin()));
create policy p0c71_messages_chat_insert on public.messages for insert to authenticated
  with check (user_id=(select auth.uid()) and chat_id is not null and project_id is null and exists (
    select 1 from public.chats c where c.id=messages.chat_id
      and ((c.type='support' and c.user_id=(select auth.uid()))
        or coalesce(c.participants,'{}'::uuid[]) @> array[(select auth.uid())]::uuid[])
  ));
create policy p0c71_messages_project_insert on public.messages for insert to authenticated
  with check (user_id=(select auth.uid()) and chat_id is null and project_id is not null and exists (
    select 1 from public.projects p where p.id=messages.project_id
      and (p.client_id=(select auth.uid()) or p.developer_id=(select auth.uid()))
  ));

create policy p0c71_messages_admin_update on public.messages for update to authenticated
  using ((select public.is_susanoo_admin())) with check ((select public.is_susanoo_admin()));
create policy p0c71_messages_author_chat_update on public.messages for update to authenticated
  using (user_id=(select auth.uid()) and chat_id is not null and project_id is null and exists (
    select 1 from public.chats c where c.id=messages.chat_id
      and ((c.type='support' and c.user_id=(select auth.uid()))
        or coalesce(c.participants,'{}'::uuid[]) @> array[(select auth.uid())]::uuid[])
  )) with check (user_id=(select auth.uid()) and chat_id is not null and project_id is null);
create policy p0c71_messages_author_project_update on public.messages for update to authenticated
  using (user_id=(select auth.uid()) and chat_id is null and project_id is not null and exists (
    select 1 from public.projects p where p.id=messages.project_id
      and (p.client_id=(select auth.uid()) or p.developer_id=(select auth.uid()))
  )) with check (user_id=(select auth.uid()) and chat_id is null and project_id is not null);

create policy p0c71_messages_admin_delete on public.messages for delete to authenticated
  using ((select public.is_susanoo_admin()));
create policy p0c71_messages_author_chat_delete on public.messages for delete to authenticated
  using (user_id=(select auth.uid()) and chat_id is not null and project_id is null and exists (
    select 1 from public.chats c where c.id=messages.chat_id
      and ((c.type='support' and c.user_id=(select auth.uid()))
        or coalesce(c.participants,'{}'::uuid[]) @> array[(select auth.uid())]::uuid[])
  ));
create policy p0c71_messages_author_project_delete on public.messages for delete to authenticated
  using (user_id=(select auth.uid()) and chat_id is null and project_id is not null and exists (
    select 1 from public.projects p where p.id=messages.project_id
      and (p.client_id=(select auth.uid()) or p.developer_id=(select auth.uid()))
  ));

-- Keep legacy direct conversations readable/leavable without allowing ownership changes.
create or replace function public.leave_chat(p_chat_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare caller_id uuid := auth.uid(); changed integer;
begin
  if caller_id is null or p_chat_id is null then return false; end if;
  if exists (select 1 from public.chats c where c.id=p_chat_id and c.type='support' and c.user_id=caller_id) then
    delete from public.messages m where m.chat_id=p_chat_id;
    delete from public.chats c where c.id=p_chat_id and c.type='support' and c.user_id=caller_id;
    get diagnostics changed = row_count;
    return changed=1;
  end if;
  update public.chats c
    set participants=array_remove(coalesce(c.participants,'{}'::uuid[]),caller_id)
    where c.id=p_chat_id and c.type in ('dm','direct','support')
      and coalesce(c.participants,'{}'::uuid[]) @> array[caller_id];
  get diagnostics changed = row_count;
  return changed=1;
end;
$$;
revoke all on function public.leave_chat(uuid) from public, anon, authenticated;
grant execute on function public.leave_chat(uuid) to authenticated;
