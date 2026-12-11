-- DATA-FREE extension, only after the approved eight-table disposable baseline.
BEGIN;
DO $identity$ BEGIN IF current_user<>'supabase_admin' OR current_database() !~ '^commerce_test_compatibility_[0-9]{8}_[0-9]{6}_[a-f0-9]{6}$' OR current_setting('susanoo.compatibility.approved_database',true) IS DISTINCT FROM current_database() OR to_regclass('public.chats') IS NOT NULL OR to_regnamespace('storage') IS NOT NULL THEN RAISE EXCEPTION 'HOLD: new explicitly authorized disposable target required'; END IF; END $identity$;
SET LOCAL ROLE postgres;
RESET ROLE;
CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $jwt$
 SELECT coalesce(nullif(current_setting('request.jwt.claim',true),''),nullif(current_setting('request.jwt.claims',true),''))::jsonb;
$jwt$;
ALTER FUNCTION auth.jwt() OWNER TO supabase_auth_admin;
GRANT EXECUTE ON FUNCTION auth.jwt() TO anon,authenticated,service_role,postgres;
SET LOCAL ROLE postgres;
CREATE OR REPLACE FUNCTION public.is_admin()
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  SELECT (
    COALESCE(
      (auth.jwt() -> 'app_metadata' ->> 'is_admin')::boolean,
      false
    ) = true
    OR
    auth.uid() IN (
      'f981bed8-1965-478b-84d1-c7de041731dc'::uuid,
      '9f285817-8dfd-48da-a797-c6caeda9906b'::uuid
    )
  );
$function$
;
REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated,service_role;

CREATE TABLE public."chats" (
 "id" uuid DEFAULT gen_random_uuid() NOT NULL,
 "name" text NOT NULL,
 "type" text DEFAULT 'group'::text,
 "is_pinned" boolean DEFAULT false,
 "created_at" timestamp with time zone DEFAULT now(),
 "participants" uuid[] DEFAULT '{}'::uuid[],
 "user_id" uuid
);
ALTER TABLE public."chats" ADD CONSTRAINT "chats_pkey" PRIMARY KEY (id);
CREATE TABLE public."messages" (
 "id" uuid DEFAULT gen_random_uuid() NOT NULL,
 "project_id" uuid,
 "user_id" uuid,
 "content" text NOT NULL,
 "created_at" timestamp with time zone DEFAULT now(),
 "chat_id" uuid,
 "sender_name" text DEFAULT 'Susanoo HQ'::text
);
ALTER TABLE public."messages" ADD CONSTRAINT "messages_chat_id_fkey" FOREIGN KEY (chat_id) REFERENCES chats(id) ON DELETE CASCADE;
ALTER TABLE public."messages" ADD CONSTRAINT "messages_pkey" PRIMARY KEY (id);
ALTER TABLE public."messages" ADD CONSTRAINT "messages_project_id_fkey" FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE;
ALTER TABLE public."messages" ADD CONSTRAINT "p0c11_message_context_xor" CHECK ((chat_id IS NOT NULL) <> (project_id IS NOT NULL)) NOT VALID;
ALTER TABLE public."messages" ENABLE ROW LEVEL SECURITY;
CREATE TABLE public."notifications" (
 "id" uuid DEFAULT gen_random_uuid() NOT NULL,
 "title" text NOT NULL,
 "content" text NOT NULL,
 "type" text DEFAULT 'info'::text,
 "read" boolean DEFAULT false,
 "user_id" uuid,
 "created_at" timestamp with time zone DEFAULT now()
);
ALTER TABLE public."notifications" ADD CONSTRAINT "notifications_pkey" PRIMARY KEY (id);
ALTER TABLE public."notifications" ADD CONSTRAINT "notifications_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public."notifications" ENABLE ROW LEVEL SECURITY;
CREATE TABLE public."likes" (
 "id" uuid DEFAULT gen_random_uuid() NOT NULL,
 "user_id" uuid,
 "project_id" uuid,
 "created_at" timestamp with time zone DEFAULT now()
);
ALTER TABLE public."likes" ADD CONSTRAINT "likes_pkey" PRIMARY KEY (id);
ALTER TABLE public."likes" ADD CONSTRAINT "likes_project_id_fkey" FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE;
ALTER TABLE public."likes" ADD CONSTRAINT "likes_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public."likes" ADD CONSTRAINT "likes_user_id_project_id_key" UNIQUE (user_id, project_id);
ALTER TABLE public."likes" ENABLE ROW LEVEL SECURITY;
CREATE TABLE public."custom_site_requests" (
 "id" uuid DEFAULT gen_random_uuid() NOT NULL,
 "client_id" uuid NOT NULL,
 "project_name" text NOT NULL,
 "business_type" text NOT NULL,
 "description" text NOT NULL,
 "requirements" text,
 "budget_range" text,
 "desired_deadline" date,
 "reference_url" text,
 "assignment_type" text DEFAULT 'team'::text NOT NULL,
 "preferred_developer_id" uuid,
 "status" text DEFAULT 'submitted'::text NOT NULL,
 "chat_id" uuid,
 "created_at" timestamp with time zone DEFAULT now() NOT NULL,
 "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE public."custom_site_requests" ADD CONSTRAINT "custom_site_requests_assignment_check" CHECK (assignment_type = 'team'::text AND preferred_developer_id IS NULL OR assignment_type = 'developer'::text AND preferred_developer_id IS NOT NULL);
ALTER TABLE public."custom_site_requests" ADD CONSTRAINT "custom_site_requests_assignment_type_check" CHECK (assignment_type = ANY (ARRAY['team'::text, 'developer'::text]));
ALTER TABLE public."custom_site_requests" ADD CONSTRAINT "custom_site_requests_chat_id_fkey" FOREIGN KEY (chat_id) REFERENCES chats(id) ON DELETE SET NULL;
ALTER TABLE public."custom_site_requests" ADD CONSTRAINT "custom_site_requests_client_id_fkey" FOREIGN KEY (client_id) REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public."custom_site_requests" ADD CONSTRAINT "custom_site_requests_client_profile_fkey" FOREIGN KEY (client_id) REFERENCES profiles(id) ON DELETE CASCADE;
ALTER TABLE public."custom_site_requests" ADD CONSTRAINT "custom_site_requests_pkey" PRIMARY KEY (id);
ALTER TABLE public."custom_site_requests" ADD CONSTRAINT "custom_site_requests_preferred_developer_id_fkey" FOREIGN KEY (preferred_developer_id) REFERENCES profiles(id) ON DELETE SET NULL;
ALTER TABLE public."custom_site_requests" ADD CONSTRAINT "custom_site_requests_status_check" CHECK (status = ANY (ARRAY['draft'::text, 'submitted'::text, 'triage'::text, 'quoted'::text, 'accepted'::text, 'in_progress'::text, 'delivered'::text, 'cancelled'::text]));
ALTER TABLE public."custom_site_requests" ENABLE ROW LEVEL SECURITY;
CREATE VIEW public.public_profiles WITH(security_invoker=false) AS SELECT id,role,name,created_at,bio,location,avatar_url,skills,education,rating,reviews,verified FROM public.profiles;
GRANT SELECT ON public.public_profiles TO anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION public.p0c11_guard_chat_participants()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  if current_user in ('anon', 'authenticated')
     and new.participants is distinct from old.participants then
    raise exception using
      errcode = '42501',
      message = 'P0-C11A.3R: participants must be changed through the leave flow';
  end if;
  return new;
end;
$function$
;
CREATE TRIGGER p0c11_guard_chat_participants BEFORE UPDATE ON public.chats FOR EACH ROW EXECUTE FUNCTION public.p0c11_guard_chat_participants();
REVOKE ALL ON public."chats" FROM PUBLIC,anon,authenticated,service_role;
GRANT INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN ON public."chats" TO "postgres";
GRANT INSERT,SELECT,UPDATE,DELETE,MAINTAIN ON public."chats" TO "anon";
GRANT INSERT,SELECT,UPDATE,DELETE,MAINTAIN ON public."chats" TO "authenticated";
GRANT INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN ON public."chats" TO "service_role";
REVOKE ALL ON public."custom_site_requests" FROM PUBLIC,anon,authenticated,service_role;
GRANT INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN ON public."custom_site_requests" TO "postgres";
GRANT INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN ON public."custom_site_requests" TO "service_role";
GRANT INSERT,SELECT,UPDATE ON public."custom_site_requests" TO "authenticated";
REVOKE ALL ON public."likes" FROM PUBLIC,anon,authenticated,service_role;
GRANT INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN ON public."likes" TO "postgres";
GRANT INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN ON public."likes" TO "service_role";
GRANT DELETE ON public."likes" TO "authenticated";
GRANT INSERT("user_id"),SELECT("user_id") ON public."likes" TO authenticated;
GRANT INSERT("project_id"),SELECT("project_id") ON public."likes" TO authenticated;
REVOKE ALL ON public."messages" FROM PUBLIC,anon,authenticated,service_role;
GRANT INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN ON public."messages" TO "postgres";
GRANT INSERT,SELECT,UPDATE,DELETE,MAINTAIN ON public."messages" TO "anon";
GRANT INSERT,SELECT,UPDATE,DELETE,MAINTAIN ON public."messages" TO "authenticated";
GRANT INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN ON public."messages" TO "service_role";
REVOKE ALL ON public."notifications" FROM PUBLIC,anon,authenticated,service_role;
GRANT INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN ON public."notifications" TO "postgres";
GRANT INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN ON public."notifications" TO "service_role";
GRANT SELECT("id") ON public."notifications" TO authenticated;
GRANT SELECT("title") ON public."notifications" TO authenticated;
GRANT SELECT("content") ON public."notifications" TO authenticated;
GRANT SELECT("type") ON public."notifications" TO authenticated;
GRANT SELECT("read"),UPDATE("read") ON public."notifications" TO authenticated;
GRANT SELECT("user_id") ON public."notifications" TO authenticated;
GRANT SELECT("created_at") ON public."notifications" TO authenticated;
CREATE POLICY "Admins can update custom requests" ON custom_site_requests AS PERMISSIVE FOR UPDATE TO "authenticated" USING(is_admin()) WITH CHECK(is_admin());
CREATE POLICY "Admins can view custom requests" ON custom_site_requests AS PERMISSIVE FOR SELECT TO "authenticated" USING(is_admin());
CREATE POLICY "Assigned developers can view custom requests" ON custom_site_requests AS PERMISSIVE FOR SELECT TO "authenticated" USING((( SELECT auth.uid() AS uid)) = preferred_developer_id);
CREATE POLICY "Clients can create own custom requests" ON custom_site_requests AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK((( SELECT auth.uid() AS uid)) = client_id AND status = 'submitted'::text);
CREATE POLICY "Clients can update own custom requests" ON custom_site_requests AS PERMISSIVE FOR UPDATE TO "authenticated" USING((( SELECT auth.uid() AS uid)) = client_id AND (status = ANY (ARRAY['draft'::text, 'submitted'::text]))) WITH CHECK((( SELECT auth.uid() AS uid)) = client_id AND (status = ANY (ARRAY['draft'::text, 'submitted'::text, 'cancelled'::text])));
CREATE POLICY "Clients can view own custom requests" ON custom_site_requests AS PERMISSIVE FOR SELECT TO "authenticated" USING((( SELECT auth.uid() AS uid)) = client_id);
CREATE POLICY "Permitir full access para autenticados" ON messages AS PERMISSIVE FOR ALL TO "authenticated" USING(true);
CREATE POLICY "Users can delete their own messages" ON messages AS PERMISSIVE FOR DELETE TO "authenticated" USING(auth.uid() = user_id);
CREATE POLICY "Users can insert their own messages" ON messages AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK(auth.uid() = user_id OR auth.uid()::text = '00000000-0000-0000-0000-000000000000'::text);
CREATE POLICY "Users can update their own messages" ON messages AS PERMISSIVE FOR UPDATE TO "authenticated" USING(auth.uid() = user_id);
CREATE POLICY "Users can view messages" ON messages AS PERMISSIVE FOR SELECT TO "authenticated","anon" USING(true);
CREATE POLICY "h2c_likes_delete_own" ON likes AS PERMISSIVE FOR DELETE TO "authenticated" USING(user_id = (( SELECT auth.uid() AS uid)));
CREATE POLICY "h2c_likes_insert_own" ON likes AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK(user_id = (( SELECT auth.uid() AS uid)));
CREATE POLICY "h2c_likes_select_own" ON likes AS PERMISSIVE FOR SELECT TO "authenticated" USING(user_id = (( SELECT auth.uid() AS uid)));
CREATE POLICY "h2g_notifications_select_visible" ON notifications AS PERMISSIVE FOR SELECT TO "authenticated" USING(user_id = (( SELECT auth.uid() AS uid)) OR user_id IS NULL);
CREATE POLICY "h2g_notifications_update_own" ON notifications AS PERMISSIVE FOR UPDATE TO "authenticated" USING(user_id = (( SELECT auth.uid() AS uid))) WITH CHECK(user_id = (( SELECT auth.uid() AS uid)));
RESET ROLE;
CREATE SCHEMA storage AUTHORIZATION supabase_storage_admin;
GRANT USAGE ON SCHEMA storage TO anon,authenticated,service_role,postgres;
GRANT USAGE ON SCHEMA auth TO supabase_storage_admin;
SET LOCAL ROLE supabase_storage_admin;
CREATE TABLE storage.buckets(id text PRIMARY KEY,name text NOT NULL,public boolean DEFAULT false,file_size_limit bigint,allowed_mime_types text[]);
CREATE TABLE storage.objects(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),bucket_id text REFERENCES storage.buckets(id),name text NOT NULL,metadata jsonb,owner_id text,UNIQUE(bucket_id,name));
ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
GRANT ALL ON storage.buckets,storage.objects TO postgres WITH GRANT OPTION;
GRANT ALL ON storage.buckets,storage.objects TO service_role;
GRANT SELECT,INSERT,UPDATE,DELETE ON storage.objects TO anon,authenticated;
CREATE FUNCTION storage.foldername(name text) RETURNS text[] LANGUAGE sql IMMUTABLE AS 'SELECT (string_to_array(name,''/''))[1:array_length(string_to_array(name,''/''),1)-1]';
GRANT EXECUTE ON FUNCTION storage.foldername(text) TO anon,authenticated,service_role,postgres;
INSERT INTO storage.buckets(id,name,public) VALUES('avatars','avatars',true),('chat_attachments','chat_attachments',true),('project_files','project_files',true),('teams_media','teams_media',true);
CREATE POLICY "Acesso 1oj01fe_0" ON storage.objects AS PERMISSIVE FOR SELECT TO PUBLIC USING(bucket_id = 'avatars'::text);
CREATE POLICY "Acesso 1oj01fe_1" ON storage.objects AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK(bucket_id = 'avatars'::text);
CREATE POLICY "Acesso 1oj01fe_2" ON storage.objects AS PERMISSIVE FOR UPDATE TO PUBLIC USING(bucket_id = 'avatars'::text);
CREATE POLICY "Acesso 1oj01fe_3" ON storage.objects AS PERMISSIVE FOR DELETE TO PUBLIC USING(bucket_id = 'avatars'::text);
CREATE POLICY "Authenticated Delete chat_attachments" ON storage.objects AS PERMISSIVE FOR DELETE TO "authenticated" USING(bucket_id = 'chat_attachments'::text);
CREATE POLICY "Authenticated Display chat_attachments" ON storage.objects AS PERMISSIVE FOR SELECT TO "authenticated","anon" USING(bucket_id = 'chat_attachments'::text);
CREATE POLICY "Authenticated Update chat_attachments" ON storage.objects AS PERMISSIVE FOR UPDATE TO "authenticated" USING(bucket_id = 'chat_attachments'::text);
CREATE POLICY "Authenticated Upload chat_attachments" ON storage.objects AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK(bucket_id = 'chat_attachments'::text);
CREATE POLICY "Escrita_Upload_Teams" ON storage.objects AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK(bucket_id = 'teams_media'::text);
CREATE POLICY "Leitura_Publica_Teams" ON storage.objects AS PERMISSIVE FOR SELECT TO PUBLIC USING(bucket_id = 'teams_media'::text);
CREATE POLICY "Public Delete Deploy" ON storage.objects AS PERMISSIVE FOR DELETE TO PUBLIC USING(bucket_id = 'project_files'::text);
CREATE POLICY "Public Display Deploy" ON storage.objects AS PERMISSIVE FOR SELECT TO PUBLIC USING(bucket_id = 'project_files'::text);
CREATE POLICY "Public Read Chat Attachments" ON storage.objects AS PERMISSIVE FOR SELECT TO PUBLIC USING(bucket_id = 'chat_attachments'::text);
CREATE POLICY "Public Update Deploy" ON storage.objects AS PERMISSIVE FOR UPDATE TO PUBLIC USING(bucket_id = 'project_files'::text);
CREATE POLICY "Public Upload Chat Attachments" ON storage.objects AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK(bucket_id = 'chat_attachments'::text);
CREATE POLICY "Public Upload Deploy" ON storage.objects AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK(bucket_id = 'project_files'::text);
CREATE POLICY "p0c11_guard_chat_attachments_delete" ON storage.objects AS RESTRICTIVE FOR DELETE TO "anon","authenticated" USING(bucket_id <> 'chat_attachments'::text);
CREATE POLICY "p0c11_guard_chat_attachments_insert" ON storage.objects AS RESTRICTIVE FOR INSERT TO "anon","authenticated" WITH CHECK(bucket_id <> 'chat_attachments'::text);
CREATE POLICY "p0c11_guard_chat_attachments_update" ON storage.objects AS RESTRICTIVE FOR UPDATE TO "anon","authenticated" USING(bucket_id <> 'chat_attachments'::text) WITH CHECK(bucket_id <> 'chat_attachments'::text);
CREATE POLICY "p0c11_guard_project_files_delete" ON storage.objects AS RESTRICTIVE FOR DELETE TO "anon","authenticated" USING(bucket_id <> 'project_files'::text);
CREATE POLICY "p0c11_guard_project_files_insert" ON storage.objects AS RESTRICTIVE FOR INSERT TO "anon","authenticated" WITH CHECK(bucket_id <> 'project_files'::text);
CREATE POLICY "p0c11_guard_project_files_update" ON storage.objects AS RESTRICTIVE FOR UPDATE TO "anon","authenticated" USING(bucket_id <> 'project_files'::text) WITH CHECK(bucket_id <> 'project_files'::text);
RESET ROLE;
SET LOCAL ROLE postgres;
CREATE PUBLICATION supabase_realtime FOR TABLE public.messages,public.tasks;
COMMIT;

