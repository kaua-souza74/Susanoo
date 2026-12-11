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

-- Metadata may only be written/deleted by server routes after object validation/cleanup.
revoke insert,delete on public.message_attachments from anon,authenticated;
drop policy if exists p0c82_attachment_insert on public.message_attachments;
drop policy if exists p0c82_attachment_delete on public.message_attachments;

-- Replace the known PUBLIC project_files CRUD policies with namespace ownership rules.
drop policy if exists "Public Delete Deploy" on storage.objects;
drop policy if exists "Public Display Deploy" on storage.objects;
drop policy if exists "Public Update Deploy" on storage.objects;
drop policy if exists "Public Upload Deploy" on storage.objects;
drop policy if exists p0c83_project_files_public_assets_read on storage.objects;
drop policy if exists p0c83_project_files_deploy_read on storage.objects;
drop policy if exists p0c83_project_files_owner_insert on storage.objects;
drop policy if exists p0c83_project_files_owner_update on storage.objects;
drop policy if exists p0c83_project_files_owner_delete on storage.objects;
drop policy if exists p0c83_project_files_deploy_insert on storage.objects;
drop policy if exists p0c83_project_files_deploy_update on storage.objects;
drop policy if exists p0c83_project_files_deploy_delete on storage.objects;

create policy p0c83_project_files_public_assets_read on storage.objects
  for select to anon,authenticated using (
    bucket_id='project_files' and (
      (storage.foldername(name))[1] in ('avatars','marketplace_covers')
    )
  );
create policy p0c83_project_files_deploy_read on storage.objects
  for select to authenticated using (
    bucket_id='project_files' and (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and ((select public.is_susanoo_admin()) or exists (
      select 1 from public.projects p where p.id::text=(storage.foldername(storage.objects.name))[1] and p.developer_id=(select auth.uid())
    ))
  );

create policy p0c83_project_files_owner_insert on storage.objects
  for insert to authenticated with check (
    bucket_id='project_files' and (
      ((storage.foldername(name))[1]='avatars' and (storage.foldername(name))[2]=(select auth.uid())::text)
      or ((storage.foldername(name))[1]='marketplace_covers' and (storage.foldername(name))[2]=(select auth.uid())::text)
    )
  );
create policy p0c83_project_files_owner_update on storage.objects
  for update to authenticated using (
    bucket_id='project_files' and (
      ((storage.foldername(name))[1]='avatars' and (storage.foldername(name))[2]=(select auth.uid())::text)
      or ((storage.foldername(name))[1]='marketplace_covers' and (storage.foldername(name))[2]=(select auth.uid())::text)
    )
  ) with check (
    bucket_id='project_files' and (
      ((storage.foldername(name))[1]='avatars' and (storage.foldername(name))[2]=(select auth.uid())::text)
      or ((storage.foldername(name))[1]='marketplace_covers' and (storage.foldername(name))[2]=(select auth.uid())::text)
    )
  );
create policy p0c83_project_files_owner_delete on storage.objects
  for delete to authenticated using (
    bucket_id='project_files' and (
      ((storage.foldername(name))[1]='avatars' and (storage.foldername(name))[2]=(select auth.uid())::text)
      or ((storage.foldername(name))[1]='marketplace_covers' and (storage.foldername(name))[2]=(select auth.uid())::text)
    )
  );

create policy p0c83_project_files_deploy_insert on storage.objects
  for insert to authenticated with check (
    bucket_id='project_files' and (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and ((select public.is_susanoo_admin()) or exists (
      select 1 from public.projects p where p.id::text=(storage.foldername(storage.objects.name))[1] and p.developer_id=(select auth.uid())
    ))
  );
create policy p0c83_project_files_deploy_update on storage.objects
  for update to authenticated using (
    bucket_id='project_files' and (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and ((select public.is_susanoo_admin()) or exists (
      select 1 from public.projects p where p.id::text=(storage.foldername(storage.objects.name))[1] and p.developer_id=(select auth.uid())
    ))
  ) with check (
    bucket_id='project_files' and (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and ((select public.is_susanoo_admin()) or exists (
      select 1 from public.projects p where p.id::text=(storage.foldername(storage.objects.name))[1] and p.developer_id=(select auth.uid())
    ))
  );
create policy p0c83_project_files_deploy_delete on storage.objects
  for delete to authenticated using (
    bucket_id='project_files' and (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and ((select public.is_susanoo_admin()) or exists (
      select 1 from public.projects p where p.id::text=(storage.foldername(storage.objects.name))[1] and p.developer_id=(select auth.uid())
    ))
  );

-- Public URL reads remain available for previously published project_files.
