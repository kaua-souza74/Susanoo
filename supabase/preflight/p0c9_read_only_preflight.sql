-- P0-C9 / P0-C8.4 preflight. READ ONLY. Run only against the disposable staging DB.
-- No UPDATE/DELETE/INSERT/DDL statements are included.

-- 1) Legacy messages that will block P0-C7.1's exactly-one-context constraint.
select id, chat_id, project_id
from public.messages
where (chat_id is null and project_id is null)
   or (chat_id is not null and project_id is not null)
order by id;

-- 2) Rows that will block the commerce cart NOT NULL conversion.
select id, user_id, project_id
from public.cart_items
where user_id is null or project_id is null
order by id;

-- 3) Legacy marketplace ZIP references and stored public ZIP objects.
select id, dev_id, delivery_type, zip_url
from public.marketplace_templates
where delivery_type = 'zip'
  and (zip_url ilike '%/storage/v1/object/public/project_files/marketplace_zips/%'
    or zip_url ilike '%/object/public/project_files/marketplace_zips/%'
    or zip_url like 'marketplace_zips/%')
order by id;
select bucket_id, name, owner_id, metadata->>'mimetype' as mime_type, metadata->>'size' as size
from storage.objects
where bucket_id='project_files' and name like 'marketplace_zips/%'
order by name;

-- 4) Existing chat shape to exercise legacy direct-chat policy behavior.
select type, count(*) as chat_count,
       count(*) filter (where user_id is null) as missing_owner,
       count(*) filter (where cardinality(coalesce(participants,'{}'::uuid[])) < 2) as fewer_than_two_participants
from public.chats
group by type order by type;
select id, type, user_id, participants
from public.chats where type='direct' order by id;

-- 5) Bucket settings and object counts. Review before any bucket recreation/configuration.
select id, name, public, file_size_limit, allowed_mime_types
from storage.buckets
where id in ('project_files','marketplace-deliveries','chat_attachments_v2',
             'susanoo_public_assets','project_files_private')
order by id;
select bucket_id, count(*) as object_count,
       count(*) filter (where owner_id is null) as objects_without_owner,
       sum(case when coalesce(metadata->>'size','') ~ '^[0-9]+$'
                then (metadata->>'size')::bigint else null end) as total_bytes
from storage.objects
where bucket_id in ('project_files','marketplace-deliveries','chat_attachments_v2',
                    'susanoo_public_assets','project_files_private')
group by bucket_id order by bucket_id;

-- 6) Classify project_files namespaces without inferring unknown objects.
select case
         when name like 'avatars/%' then 'avatars'
         when name like 'marketplace_covers/%' then 'marketplace_covers'
         when name like 'covers/%' then 'covers'
         when name like 'marketplace_zips/%' then 'legacy_marketplace_zips'
         when split_part(name,'/',1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then 'project_uuid_prefix_unclassified'
         else 'UNKNOWN'
       end as namespace,
       count(*) as object_count,
       sum(case when coalesce(metadata->>'size','') ~ '^[0-9]+$'
                then (metadata->>'size')::bigint else null end) as total_bytes,
       min(name) as example_path
from storage.objects where bucket_id='project_files'
group by 1 order by 1;
select name, owner_id, metadata->>'mimetype' as mime_type, metadata->>'size' as size
from storage.objects
where bucket_id='project_files'
  and name not like 'avatars/%' and name not like 'marketplace_covers/%'
  and name not like 'covers/%' and name not like 'marketplace_zips/%'
  and split_part(name,'/',1) !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
order by name;

-- 7) Legacy cleanup queue health before C8.4; no storage object is read/changed.
select retry_count, count(*) as rows,
       count(*) filter (where bucket <> 'chat_attachments_v2') as unexpected_bucket
from public.p0c83_attachment_orphan_cleanup
group by retry_count order by retry_count;

-- 8) Commerce migration exact guard: templates not yet marked pending by default.
select column_default
from information_schema.columns
where table_schema='public' and table_name='marketplace_templates'
  and column_name='status';

-- Any non-empty blocker result must be triaged before applying the dependent migration.
