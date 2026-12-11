-- DATA-FREE baseline for a NEW disposable compatibility database only.
-- Eight public relation definitions/constraints/policies/ACLs from the verified
-- SELECT-only Production catalog (2026-11-20). auth.users/auth.uid are reused
-- from marketplace_rls_candidate_disposable_baseline.sql, not new Auth services.
-- No real users, messages, payments, files, roles or remote connections.
BEGIN;
DO $target$
BEGIN
 IF current_user<>'supabase_admin'
 OR current_database() !~ '^commerce_test_compatibility_[a-z0-9_]+$'
 OR current_setting('susanoo.compatibility.approved_database',true) IS DISTINCT FROM current_database()
 OR EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind IN ('r','v','m','p'))
 OR to_regnamespace('auth') IS NOT NULL THEN
   RAISE EXCEPTION 'HOLD: fresh, explicitly authorized disposable database required';
 END IF;
END
$target$;
-- Source SHA-256: 71B316E06B4E81E43100EFCA030B8FF493C56B7DBCA866DE38A353F8DF2CDB38
CREATE SCHEMA auth AUTHORIZATION supabase_admin;
GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role, postgres;
GRANT ALL ON SCHEMA auth TO supabase_auth_admin;
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role, postgres;

CREATE TABLE auth.users (
    instance_id uuid,
    id uuid NOT NULL,
    aud character varying(255),
    role character varying(255),
    email character varying(255),
    encrypted_password character varying(255),
    email_confirmed_at timestamp with time zone,
    invited_at timestamp with time zone,
    confirmation_token character varying(255),
    confirmation_sent_at timestamp with time zone,
    recovery_token character varying(255),
    recovery_sent_at timestamp with time zone,
    email_change_token_new character varying(255),
    email_change character varying(255),
    email_change_sent_at timestamp with time zone,
    last_sign_in_at timestamp with time zone,
    raw_app_meta_data jsonb,
    raw_user_meta_data jsonb,
    is_super_admin boolean,
    created_at timestamp with time zone,
    updated_at timestamp with time zone,
    phone text DEFAULT NULL::character varying,
    phone_confirmed_at timestamp with time zone,
    phone_change text DEFAULT ''::character varying,
    phone_change_token character varying(255) DEFAULT ''::character varying,
    phone_change_sent_at timestamp with time zone,
    confirmed_at timestamp with time zone GENERATED ALWAYS AS (LEAST(email_confirmed_at, phone_confirmed_at)) STORED,
    email_change_token_current character varying(255) DEFAULT ''::character varying,
    email_change_confirm_status smallint DEFAULT 0,
    banned_until timestamp with time zone,
    reauthentication_token character varying(255) DEFAULT ''::character varying,
    reauthentication_sent_at timestamp with time zone,
    is_sso_user boolean DEFAULT false NOT NULL,
    deleted_at timestamp with time zone,
    is_anonymous boolean DEFAULT false NOT NULL,
    CONSTRAINT users_email_change_confirm_status_check CHECK (email_change_confirm_status >= 0 AND email_change_confirm_status <= 2),
    CONSTRAINT users_phone_key UNIQUE (phone),
    CONSTRAINT users_pkey PRIMARY KEY (id)
);
ALTER TABLE auth.users OWNER TO supabase_auth_admin;
ALTER TABLE auth.users ENABLE ROW LEVEL SECURITY;
GRANT INSERT, REFERENCES, DELETE, TRIGGER, TRUNCATE, UPDATE ON TABLE auth.users TO postgres;
GRANT SELECT ON TABLE auth.users TO postgres;
CREATE UNIQUE INDEX users_email_partial_key ON auth.users USING btree (email) WHERE is_sso_user = false;

CREATE FUNCTION auth.uid() RETURNS uuid
    LANGUAGE sql STABLE
    AS $$
      SELECT COALESCE(
        NULLIF(current_setting('request.jwt.claim.sub', true), ''),
        (NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')
      )::uuid
    $$;
ALTER FUNCTION auth.uid() OWNER TO supabase_auth_admin;
GRANT EXECUTE ON FUNCTION auth.uid() TO anon, authenticated, service_role, postgres;

SET LOCAL ROLE postgres;
CREATE TABLE public."profiles" (
  "id" uuid NOT NULL,
  "role" text DEFAULT 'client'::text,
  "name" text NOT NULL,
  "created_at" timestamp with time zone DEFAULT now(),
  "email" text,
  "bio" text,
  "location" text,
  "avatar_url" text,
  "skills" text[] DEFAULT '{}'::text[],
  "education" text,
  "rating" numeric(3,1) DEFAULT 5.0,
  "reviews" integer DEFAULT 0,
  "verified" boolean DEFAULT false,
  "likes_private" boolean DEFAULT false,
  "onboarding_completed" boolean DEFAULT false NOT NULL
);
CREATE TABLE public."projects" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "name" text NOT NULL,
  "client_id" uuid,
  "status" text DEFAULT 'em_desenvolvimento'::text,
  "domain_url" text,
  "created_at" timestamp with time zone DEFAULT now(),
  "is_pinned" boolean DEFAULT false,
  "deploy_url" text,
  "deploy_status" text DEFAULT 'idle'::text,
  "last_deploy" timestamp with time zone,
  "environment" text DEFAULT 'Production'::text,
  "manual_progress" integer DEFAULT 0,
  "cover_url" text,
  "show_in_gallery" boolean DEFAULT false,
  "description" text,
  "timeline_requested" boolean DEFAULT false,
  "video_url" text,
  "product_type" text DEFAULT 'ready_made'::text,
  "developer_id" uuid
);
CREATE TABLE public."tasks" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "project_id" uuid,
  "title" text NOT NULL,
  "description" text,
  "status" text DEFAULT 'todo'::text,
  "created_at" timestamp with time zone DEFAULT now(),
  "assignee" text
);
CREATE TABLE public."timeline_steps" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "project_id" uuid,
  "title" text NOT NULL,
  "description" text,
  "date" text,
  "status" text DEFAULT 'upcoming'::text,
  "order_index" integer DEFAULT 0,
  "created_at" timestamp with time zone DEFAULT now(),
  "photo_url" text
);
CREATE TABLE public."marketplace_templates" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "dev_id" uuid NOT NULL,
  "name" text NOT NULL,
  "description" text,
  "category" text NOT NULL,
  "demo_url" text NOT NULL,
  "delivery_type" text NOT NULL,
  "github_url" text,
  "zip_url" text,
  "price" numeric(10,2) NOT NULL,
  "tags" text[] DEFAULT '{}'::text[],
  "cover_images" text[] DEFAULT '{}'::text[],
  "status" text DEFAULT 'pending'::text,
  "views" integer DEFAULT 0,
  "sales_count" integer DEFAULT 0,
  "created_at" timestamp with time zone DEFAULT now(),
  "updated_at" timestamp with time zone DEFAULT now()
);
CREATE TABLE public."cart_items" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid,
  "project_id" uuid,
  "created_at" timestamp with time zone DEFAULT now()
);
CREATE TABLE public."marketplace_purchases" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "template_id" uuid,
  "buyer_id" uuid,
  "dev_id" uuid,
  "price_paid" numeric(10,2) NOT NULL,
  "platform_fee" numeric(10,2) NOT NULL,
  "dev_revenue" numeric(10,2) NOT NULL,
  "status" text DEFAULT 'pending'::text,
  "chat_opened" boolean DEFAULT false,
  "created_at" timestamp with time zone DEFAULT now()
);
CREATE TABLE public."reviews" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "created_at" timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL,
  "user_id" uuid NOT NULL,
  "user_name" text NOT NULL,
  "project_id" uuid,
  "developer_id" uuid,
  "rating" integer NOT NULL,
  "comment" text NOT NULL
);
ALTER TABLE public."tasks" ADD CONSTRAINT "tasks_pkey" PRIMARY KEY (id);
ALTER TABLE public."timeline_steps" ADD CONSTRAINT "timeline_steps_pkey" PRIMARY KEY (id);
ALTER TABLE public."marketplace_templates" ADD CONSTRAINT "marketplace_templates_pkey" PRIMARY KEY (id);
ALTER TABLE public."marketplace_purchases" ADD CONSTRAINT "marketplace_purchases_pkey" PRIMARY KEY (id);
ALTER TABLE public."reviews" ADD CONSTRAINT "reviews_pkey" PRIMARY KEY (id);
ALTER TABLE public."profiles" ADD CONSTRAINT "profiles_pkey" PRIMARY KEY (id);
ALTER TABLE public."projects" ADD CONSTRAINT "projects_pkey" PRIMARY KEY (id);
ALTER TABLE public."cart_items" ADD CONSTRAINT "cart_items_pkey" PRIMARY KEY (id);
ALTER TABLE public."cart_items" ADD CONSTRAINT "cart_items_user_id_project_id_key" UNIQUE (user_id, project_id);
ALTER TABLE public."tasks" ADD CONSTRAINT "tasks_project_id_fkey" FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE;
ALTER TABLE public."tasks" ADD CONSTRAINT "tasks_status_check" CHECK ((status = ANY (ARRAY['todo'::text, 'doing'::text, 'review'::text, 'done'::text])));
ALTER TABLE public."timeline_steps" ADD CONSTRAINT "timeline_steps_project_id_fkey" FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE;
ALTER TABLE public."marketplace_templates" ADD CONSTRAINT "marketplace_templates_delivery_type_check" CHECK ((delivery_type = ANY (ARRAY['github'::text, 'zip'::text])));
ALTER TABLE public."marketplace_templates" ADD CONSTRAINT "marketplace_templates_dev_id_fkey" FOREIGN KEY (dev_id) REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public."marketplace_templates" ADD CONSTRAINT "marketplace_templates_price_check" CHECK ((price >= (0)::numeric));
ALTER TABLE public."marketplace_templates" ADD CONSTRAINT "marketplace_templates_status_check" CHECK ((status = ANY (ARRAY['pending'::text, 'approved'::text, 'rejected'::text])));
ALTER TABLE public."marketplace_templates" ADD CONSTRAINT "p0c11_no_legacy_marketplace_zip" CHECK (((delivery_type <> 'zip'::text) OR (zip_url IS NULL) OR ((zip_url !~* '(^|/)marketplace_zips/'::text) AND (zip_url !~* '/storage/v1/object/public/project_files/'::text) AND (zip_url !~* '/object/public/project_files/'::text)))) NOT VALID;
ALTER TABLE public."marketplace_purchases" ADD CONSTRAINT "marketplace_purchases_buyer_id_fkey" FOREIGN KEY (buyer_id) REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public."marketplace_purchases" ADD CONSTRAINT "marketplace_purchases_dev_id_fkey" FOREIGN KEY (dev_id) REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public."marketplace_purchases" ADD CONSTRAINT "marketplace_purchases_status_check" CHECK ((status = ANY (ARRAY['pending'::text, 'completed'::text, 'disputed'::text])));
ALTER TABLE public."marketplace_purchases" ADD CONSTRAINT "marketplace_purchases_template_id_fkey" FOREIGN KEY (template_id) REFERENCES marketplace_templates(id) ON DELETE SET NULL;
ALTER TABLE public."reviews" ADD CONSTRAINT "review_target_check" CHECK ((((project_id IS NOT NULL) AND (developer_id IS NULL)) OR ((project_id IS NULL) AND (developer_id IS NOT NULL))));
ALTER TABLE public."reviews" ADD CONSTRAINT "reviews_developer_id_fkey" FOREIGN KEY (developer_id) REFERENCES profiles(id) ON DELETE CASCADE;
ALTER TABLE public."reviews" ADD CONSTRAINT "reviews_project_id_fkey" FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE;
ALTER TABLE public."reviews" ADD CONSTRAINT "reviews_rating_check" CHECK (((rating >= 1) AND (rating <= 5)));
ALTER TABLE public."reviews" ADD CONSTRAINT "reviews_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public."profiles" ADD CONSTRAINT "profiles_id_fkey" FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public."projects" ADD CONSTRAINT "projects_client_id_fkey" FOREIGN KEY (client_id) REFERENCES profiles(id) ON DELETE CASCADE;
ALTER TABLE public."projects" ADD CONSTRAINT "projects_developer_id_fkey" FOREIGN KEY (developer_id) REFERENCES profiles(id);
ALTER TABLE public."cart_items" ADD CONSTRAINT "cart_items_project_id_fkey" FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE;
ALTER TABLE public."cart_items" ADD CONSTRAINT "cart_items_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
CREATE OR REPLACE FUNCTION public.update_marketplace_updated_at()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$function$
;
ALTER FUNCTION public."update_marketplace_updated_at"() OWNER TO postgres;
REVOKE ALL ON FUNCTION public."update_marketplace_updated_at"() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public."update_marketplace_updated_at"() TO PUBLIC;
GRANT EXECUTE ON FUNCTION public."update_marketplace_updated_at"() TO "postgres";
GRANT EXECUTE ON FUNCTION public."update_marketplace_updated_at"() TO "anon";
GRANT EXECUTE ON FUNCTION public."update_marketplace_updated_at"() TO "authenticated";
GRANT EXECUTE ON FUNCTION public."update_marketplace_updated_at"() TO "service_role";
CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_role text;
  v_raw_role text;
  v_name text;
BEGIN
  v_raw_role := lower(
    trim(COALESCE(new.raw_user_meta_data->>'role', ''))
  );

  IF v_raw_role = 'developer' THEN
    v_role := 'developer';
  ELSE
    v_role := 'client';
  END IF;

  v_name := COALESCE(
    NULLIF(trim(new.raw_user_meta_data->>'full_name'), ''),
    NULLIF(trim(new.raw_user_meta_data->>'name'), ''),
    new.email
  );

  INSERT INTO public.profiles (
    id,
    name,
    email,
    role
  )
  VALUES (
    new.id,
    v_name,
    new.email,
    v_role
  );

  RETURN new;
END;
$function$
;
ALTER FUNCTION public."handle_new_user"() OWNER TO postgres;
REVOKE ALL ON FUNCTION public."handle_new_user"() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public."handle_new_user"() TO "postgres";
GRANT EXECUTE ON FUNCTION public."handle_new_user"() TO "service_role";
CREATE OR REPLACE FUNCTION public.p0c11_guard_project_deploy_fields()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  if current_user in ('anon', 'authenticated') and (
    new.deploy_url is distinct from old.deploy_url
    or new.deploy_status is distinct from old.deploy_status
    or new.last_deploy is distinct from old.last_deploy
    or new.environment is distinct from old.environment
  ) then
    raise exception using
      errcode = '42501',
      message = 'P0-C11A.3R: deployment fields require the trusted server';
  end if;
  return new;
end;
$function$
;
ALTER FUNCTION public."p0c11_guard_project_deploy_fields"() OWNER TO postgres;
REVOKE ALL ON FUNCTION public."p0c11_guard_project_deploy_fields"() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public."p0c11_guard_project_deploy_fields"() TO "postgres";
GRANT EXECUTE ON FUNCTION public."p0c11_guard_project_deploy_fields"() TO "service_role";
CREATE OR REPLACE FUNCTION public.p0c11_guard_marketplace_publication()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  if current_user in ('anon', 'authenticated') then
    if new.dev_id is distinct from auth.uid() then
      raise exception using errcode = '42501', message = 'P0-C11A.3R: marketplace owner must match the caller';
    end if;
    if tg_op = 'INSERT' then
      if new.status is distinct from 'pending' then
        raise exception using errcode = '42501', message = 'P0-C11A.3R: only pending marketplace submissions are allowed';
      end if;
    elsif new.dev_id is distinct from old.dev_id or new.status is distinct from old.status then
      raise exception using errcode = '42501', message = 'P0-C11A.3R: marketplace ownership and approval require the trusted server';
    end if;
    if new.delivery_type = 'zip' and new.zip_url is not null
       and (tg_op = 'INSERT' or new.dev_id is distinct from old.dev_id
         or new.delivery_type is distinct from old.delivery_type
         or new.zip_url is distinct from old.zip_url)
       and new.zip_url not like (new.dev_id::text || '/%') then
      raise exception using errcode = '42501', message = 'P0-C11A.3R: marketplace ZIP path must be owner-scoped';
    end if;
  end if;
  return new;
end;
$function$
;
ALTER FUNCTION public."p0c11_guard_marketplace_publication"() OWNER TO postgres;
REVOKE ALL ON FUNCTION public."p0c11_guard_marketplace_publication"() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public."p0c11_guard_marketplace_publication"() TO "postgres";
GRANT EXECUTE ON FUNCTION public."p0c11_guard_marketplace_publication"() TO "service_role";
CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION handle_new_user();
CREATE TRIGGER trg_marketplace_updated_at BEFORE UPDATE ON public.marketplace_templates FOR EACH ROW EXECUTE FUNCTION update_marketplace_updated_at();
CREATE TRIGGER p0c11_guard_project_deploy_fields BEFORE UPDATE ON public.projects FOR EACH ROW EXECUTE FUNCTION p0c11_guard_project_deploy_fields();
CREATE TRIGGER p0c11_guard_marketplace_publication BEFORE INSERT OR UPDATE ON public.marketplace_templates FOR EACH ROW EXECUTE FUNCTION p0c11_guard_marketplace_publication();
CREATE POLICY "Permitir full access para autenticados" ON public."tasks" AS PERMISSIVE FOR ALL TO "authenticated" USING (true);
CREATE POLICY "Qualquer pessoa pode ler avaliações" ON public."reviews" AS PERMISSIVE FOR SELECT TO PUBLIC USING (true);
CREATE POLICY "Usuários autenticados podem publicar avaliações" ON public."reviews" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ((auth.uid() = user_id));
CREATE POLICY "Usuários podem apagar suas próprias avaliações" ON public."reviews" AS PERMISSIVE FOR DELETE TO "authenticated" USING ((auth.uid() = user_id));
CREATE POLICY "profiles_select_own" ON public."profiles" AS PERMISSIVE FOR SELECT TO "authenticated" USING ((auth.uid() = id));
CREATE POLICY "profiles_update_own" ON public."profiles" AS PERMISSIVE FOR UPDATE TO "authenticated" USING ((auth.uid() = id)) WITH CHECK ((auth.uid() = id));
CREATE POLICY "projects_delete_policy" ON public."projects" AS PERMISSIVE FOR DELETE TO "authenticated" USING ((client_id = auth.uid()));
CREATE POLICY "projects_insert_policy" ON public."projects" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK (((client_id = auth.uid()) AND (developer_id IS NULL)));
CREATE POLICY "projects_select_policy" ON public."projects" AS PERMISSIVE FOR SELECT TO PUBLIC USING (((show_in_gallery = true) OR ((auth.uid() IS NOT NULL) AND ((client_id = auth.uid()) OR (developer_id = auth.uid())))));
CREATE POLICY "projects_update_policy" ON public."projects" AS PERMISSIVE FOR UPDATE TO "authenticated" USING (((client_id = auth.uid()) OR (developer_id = auth.uid()))) WITH CHECK (((client_id = auth.uid()) OR (developer_id = auth.uid())));
GRANT INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN ON TABLE public."tasks" TO "postgres";
GRANT INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN ON TABLE public."tasks" TO "anon";
GRANT INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN ON TABLE public."tasks" TO "authenticated";
GRANT INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN ON TABLE public."tasks" TO "service_role";
GRANT INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN ON TABLE public."timeline_steps" TO "postgres";
GRANT INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN ON TABLE public."timeline_steps" TO "anon";
GRANT INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN ON TABLE public."timeline_steps" TO "authenticated";
GRANT INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN ON TABLE public."timeline_steps" TO "service_role";
GRANT INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN ON TABLE public."marketplace_templates" TO "postgres";
GRANT INSERT,SELECT,UPDATE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN ON TABLE public."marketplace_templates" TO "anon";
GRANT INSERT,SELECT,UPDATE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN ON TABLE public."marketplace_templates" TO "authenticated";
GRANT INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN ON TABLE public."marketplace_templates" TO "service_role";
GRANT INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN ON TABLE public."marketplace_purchases" TO "postgres";
GRANT INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN ON TABLE public."marketplace_purchases" TO "anon";
GRANT INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN ON TABLE public."marketplace_purchases" TO "authenticated";
GRANT INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN ON TABLE public."marketplace_purchases" TO "service_role";
ALTER TABLE public."reviews" ENABLE ROW LEVEL SECURITY;
GRANT INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN ON TABLE public."reviews" TO "postgres";
GRANT INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN ON TABLE public."reviews" TO "anon";
GRANT INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN ON TABLE public."reviews" TO "authenticated";
GRANT INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN ON TABLE public."reviews" TO "service_role";
ALTER TABLE public."profiles" ENABLE ROW LEVEL SECURITY;
GRANT INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN ON TABLE public."profiles" TO "postgres";
GRANT SELECT,MAINTAIN ON TABLE public."profiles" TO "anon";
GRANT SELECT,MAINTAIN ON TABLE public."profiles" TO "authenticated";
GRANT INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN ON TABLE public."profiles" TO "service_role";
ALTER TABLE public."projects" ENABLE ROW LEVEL SECURITY;
GRANT INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN ON TABLE public."projects" TO "postgres";
GRANT SELECT,MAINTAIN ON TABLE public."projects" TO "anon";
GRANT INSERT,SELECT,DELETE,MAINTAIN ON TABLE public."projects" TO "authenticated";
GRANT INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN ON TABLE public."projects" TO "service_role";
GRANT INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN ON TABLE public."cart_items" TO "postgres";
GRANT INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN ON TABLE public."cart_items" TO "anon";
GRANT INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN ON TABLE public."cart_items" TO "authenticated";
GRANT INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN ON TABLE public."cart_items" TO "service_role";
GRANT UPDATE ("name") ON public."profiles" TO "authenticated";
GRANT UPDATE ("bio") ON public."profiles" TO "authenticated";
GRANT UPDATE ("location") ON public."profiles" TO "authenticated";
GRANT UPDATE ("avatar_url") ON public."profiles" TO "authenticated";
GRANT UPDATE ("skills") ON public."profiles" TO "authenticated";
GRANT UPDATE ("education") ON public."profiles" TO "authenticated";
GRANT UPDATE ("likes_private") ON public."profiles" TO "authenticated";
GRANT UPDATE ("onboarding_completed") ON public."profiles" TO "authenticated";
GRANT UPDATE ("name") ON public."projects" TO "authenticated";
GRANT UPDATE ("status") ON public."projects" TO "authenticated";
GRANT UPDATE ("domain_url") ON public."projects" TO "authenticated";
GRANT UPDATE ("is_pinned") ON public."projects" TO "authenticated";
GRANT UPDATE ("deploy_url") ON public."projects" TO "authenticated";
GRANT UPDATE ("deploy_status") ON public."projects" TO "authenticated";
GRANT UPDATE ("last_deploy") ON public."projects" TO "authenticated";
GRANT UPDATE ("environment") ON public."projects" TO "authenticated";
GRANT UPDATE ("manual_progress") ON public."projects" TO "authenticated";
GRANT UPDATE ("cover_url") ON public."projects" TO "authenticated";
GRANT UPDATE ("show_in_gallery") ON public."projects" TO "authenticated";
GRANT UPDATE ("description") ON public."projects" TO "authenticated";
GRANT UPDATE ("timeline_requested") ON public."projects" TO "authenticated";
GRANT UPDATE ("video_url") ON public."projects" TO "authenticated";
GRANT UPDATE ("product_type") ON public."projects" TO "authenticated";
COMMIT;

