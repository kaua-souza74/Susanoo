-- Disposable test baseline assembled from the extracted Supabase DDL in
-- commerce-schema-inspection/schema.sql and commerce-test-baseline.sql, then
-- set to the current Production pre-state supplied read-only by the user:
-- marketplace_templates RLS OFF, no policies, broad anon/authenticated ACLs.
-- Never apply this file outside a new local disposable PostgreSQL database.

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

CREATE TABLE public.profiles (
    id uuid NOT NULL,
    role text DEFAULT 'client'::text,
    name text NOT NULL,
    created_at timestamp with time zone DEFAULT now(),
    email text,
    bio text,
    location text,
    avatar_url text,
    skills text[] DEFAULT '{}'::text[],
    education text,
    rating numeric(3,1) DEFAULT 5.0,
    reviews integer DEFAULT 0,
    verified boolean DEFAULT false,
    likes_private boolean DEFAULT false,
    onboarding_completed boolean DEFAULT false NOT NULL,
    CONSTRAINT profiles_pkey PRIMARY KEY (id),
    CONSTRAINT profiles_id_fkey FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE
);
ALTER TABLE public.profiles OWNER TO postgres;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON TABLE public.profiles TO authenticated;
GRANT UPDATE (name,bio,location,avatar_url,skills,education,likes_private,onboarding_completed)
  ON TABLE public.profiles TO authenticated;
CREATE POLICY profiles_select_own ON public.profiles FOR SELECT TO authenticated USING ((SELECT auth.uid()) = id);
CREATE POLICY profiles_update_own ON public.profiles FOR UPDATE TO authenticated
  USING ((SELECT auth.uid()) = id) WITH CHECK ((SELECT auth.uid()) = id);

CREATE FUNCTION public.handle_new_user() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
DECLARE
  v_role text;
  v_raw_role text;
  v_name text;
BEGIN
  v_raw_role := lower(trim(COALESCE(new.raw_user_meta_data->>'role', '')));
  IF v_raw_role = 'developer' THEN v_role := 'developer'; ELSE v_role := 'client'; END IF;
  v_name := COALESCE(
    NULLIF(trim(new.raw_user_meta_data->>'full_name'), ''),
    NULLIF(trim(new.raw_user_meta_data->>'name'), ''),
    new.email
  );
  INSERT INTO public.profiles (id,name,email,role)
  VALUES (new.id,v_name,new.email,v_role);
  RETURN new;
END;
$$;
ALTER FUNCTION public.handle_new_user() OWNER TO postgres;
REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.handle_new_user() TO service_role;
CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

CREATE TABLE public.marketplace_templates (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    dev_id uuid NOT NULL,
    name text NOT NULL,
    description text,
    category text NOT NULL,
    demo_url text NOT NULL,
    delivery_type text NOT NULL,
    github_url text,
    zip_url text,
    price numeric(10,2) NOT NULL,
    tags text[] DEFAULT '{}'::text[],
    cover_images text[] DEFAULT '{}'::text[],
    status text DEFAULT 'pending'::text,
    views integer DEFAULT 0,
    sales_count integer DEFAULT 0,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now(),
    CONSTRAINT marketplace_templates_delivery_type_check CHECK (delivery_type = ANY (ARRAY['github'::text, 'zip'::text])),
    CONSTRAINT marketplace_templates_price_check CHECK (price >= 0::numeric),
    CONSTRAINT marketplace_templates_status_check CHECK (status = ANY (ARRAY['pending'::text, 'approved'::text, 'rejected'::text])),
    CONSTRAINT marketplace_templates_pkey PRIMARY KEY (id),
    CONSTRAINT marketplace_templates_dev_id_fkey FOREIGN KEY (dev_id) REFERENCES auth.users(id) ON DELETE CASCADE
);
ALTER TABLE public.marketplace_templates OWNER TO postgres;

-- Exact Production guard definition provided for this validation, including
-- NOT VALID. PostgreSQL still enforces a NOT VALID CHECK for new/updated rows.
ALTER TABLE public.marketplace_templates
  ADD CONSTRAINT p0c11_no_legacy_marketplace_zip CHECK (
    delivery_type <> 'zip'
    OR zip_url IS NULL
    OR (
      zip_url !~* '(^|/)marketplace_zips/'
      AND zip_url !~* '/storage/v1/object/public/project_files/'
      AND zip_url !~* '/object/public/project_files/'
    )
  ) NOT VALID;

CREATE FUNCTION public.update_marketplace_updated_at() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;
ALTER FUNCTION public.update_marketplace_updated_at() OWNER TO postgres;
CREATE TRIGGER trg_marketplace_updated_at BEFORE UPDATE ON public.marketplace_templates
  FOR EACH ROW EXECUTE FUNCTION public.update_marketplace_updated_at();

-- Initial ACL state reported from current Production; no policies and RLS OFF.
ALTER TABLE public.marketplace_templates DISABLE ROW LEVEL SECURITY;
GRANT ALL PRIVILEGES ON TABLE public.marketplace_templates TO anon, authenticated;
GRANT ALL PRIVILEGES ON TABLE public.marketplace_templates TO service_role;

DO $assert_fixture_roles$
BEGIN
  IF (SELECT rolsuper FROM pg_roles WHERE rolname='postgres')
     OR NOT (SELECT rolbypassrls FROM pg_roles WHERE rolname='postgres')
     OR NOT (SELECT rolbypassrls FROM pg_roles WHERE rolname='service_role')
     OR (SELECT rolbypassrls FROM pg_roles WHERE rolname='authenticated')
     OR (SELECT rolbypassrls FROM pg_roles WHERE rolname='anon') THEN
    RAISE EXCEPTION 'Fixture role attributes differ from Supabase PostgreSQL 17.6 contract';
  END IF;
END;
$assert_fixture_roles$;
