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
grant select, insert, delete on public.message_attachments to authenticated;

create policy p0c82_attachment_select on public.message_attachments
  for select to authenticated using (
    exists (select 1 from public.messages m where m.id=message_id)
  );
create policy p0c82_attachment_insert on public.message_attachments
  for insert to authenticated with check (
    uploader_id=(select auth.uid()) and
    exists (select 1 from public.messages m where m.id=message_id and m.user_id=(select auth.uid()))
  );
create policy p0c82_attachment_delete on public.message_attachments
  for delete to authenticated using (
    uploader_id=(select auth.uid()) or (select public.is_susanoo_admin())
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

-- Freeze legacy mutations while preserving existing public reads during staged migration.
drop policy if exists "Authenticated Delete chat_attachments" on storage.objects;
drop policy if exists "Authenticated Update chat_attachments" on storage.objects;
drop policy if exists "Authenticated Upload chat_attachments" on storage.objects;
drop policy if exists "Public Upload Chat Attachments" on storage.objects;
drop policy if exists "Escrita_Upload_Teams" on storage.objects;
-- Keep SELECT policies on legacy buckets until inventory/migration and human approval.
-- project_files remains a separately tracked blocker: its mixed public asset/deploy use needs owner-path redesign.
