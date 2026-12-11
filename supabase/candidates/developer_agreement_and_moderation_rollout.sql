-- MANUAL REVIEW/APPLY CANDIDATE — NOT APPLIED.
-- Applies to the SUSANOO Supabase project dgbubqnzzttdkmlnifsa only.
-- Before running: confirm project ref/database in Supabase Dashboard and add
-- SET LOCAL susanoo.legal.approved_database = 'postgres'; below.
-- Stop on any preflight/postflight error; do not replay blindly after partial DDL.

BEGIN;
-- SET LOCAL susanoo.legal.approved_database = 'postgres';

DO $preflight$ BEGIN
  IF current_user <> 'postgres'
     OR current_setting('susanoo.legal.approved_database', true) IS DISTINCT FROM current_database() THEN
    RAISE EXCEPTION 'Legal rollout: verify the SUSANOO project and explicitly approve this database first';
  END IF;
  IF to_regclass('public.marketplace_seller_requests') IS NULL
     OR to_regclass('public.marketplace_seller_authorizations') IS NULL
     OR to_regclass('public.marketplace_templates') IS NULL
     OR to_regclass('public.notifications') IS NULL
     OR to_regclass('public.profiles') IS NULL
     OR to_regprocedure('public.request_marketplace_seller_access()') IS NULL
     OR to_regprocedure('public.is_marketplace_seller_authorized()') IS NULL THEN
    RAISE EXCEPTION 'Expected marketplace schema is not installed; reconcile live schema before rollout';
  END IF;
  IF NOT EXISTS (
       SELECT 1 FROM pg_constraint
       WHERE conrelid='public.marketplace_templates'::regclass
         AND conname='marketplace_templates_status_check'
         AND pg_get_constraintdef(oid) ILIKE '%pending%approved%rejected%'
     ) THEN
    RAISE EXCEPTION 'Marketplace status constraint differs from reviewed schema';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.marketplace_templates'::regclass
             AND tgname='marketplace_require_developer_agreement_before_insert' AND NOT tgisinternal) THEN
    RAISE EXCEPTION 'Agreement trigger already exists; inspect it before rollout';
  END IF;
END $preflight$;

-- Record explicit, versioned consent, including existing developers who request
-- access after this rollout. The user id is intentionally retained as a legal
-- record even if an account is later removed; retention needs legal review.
CREATE TABLE public.marketplace_developer_agreement_acceptances (
  user_id uuid NOT NULL,
  agreement_version text NOT NULL CHECK (agreement_version = 'dev-marketplace-v1-2026-12-09'),
  accepted_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, agreement_version)
);
ALTER TABLE public.marketplace_developer_agreement_acceptances OWNER TO postgres;
ALTER TABLE public.marketplace_developer_agreement_acceptances ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.marketplace_developer_agreement_acceptances FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.marketplace_developer_agreement_acceptances TO authenticated, service_role;
CREATE POLICY marketplace_developer_agreement_own_read
  ON public.marketplace_developer_agreement_acceptances
  FOR SELECT TO authenticated USING ((SELECT auth.uid()) IS NOT NULL AND user_id = (SELECT auth.uid()));

CREATE FUNCTION public.accept_marketplace_developer_agreement(p_agreement_version text)
RETURNS timestamptz
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_user uuid := auth.uid(); v_accepted_at timestamptz;
BEGIN
  IF v_user IS NULL OR coalesce((auth.jwt()->>'is_anonymous')::boolean, false)
     OR NOT EXISTS (SELECT 1 FROM public.profiles WHERE id=v_user AND role='developer') THEN
    RAISE EXCEPTION 'Conta de desenvolvedor necessária' USING ERRCODE='42501';
  END IF;
  IF p_agreement_version IS DISTINCT FROM 'dev-marketplace-v1-2026-12-09' THEN
    RAISE EXCEPTION 'Versão do acordo inválida ou desatualizada' USING ERRCODE='22023';
  END IF;
  INSERT INTO public.marketplace_developer_agreement_acceptances(user_id, agreement_version)
    VALUES (v_user, p_agreement_version)
    ON CONFLICT (user_id, agreement_version) DO NOTHING;
  SELECT accepted_at INTO v_accepted_at
    FROM public.marketplace_developer_agreement_acceptances
    WHERE user_id=v_user AND agreement_version=p_agreement_version;
  RETURN v_accepted_at;
END
$$;
ALTER FUNCTION public.accept_marketplace_developer_agreement(text) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.accept_marketplace_developer_agreement(text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.accept_marketplace_developer_agreement(text) TO authenticated;

-- A browser cannot submit a new marketplace product until it has accepted the
-- current agreement. This also covers already-authorized developer accounts.
CREATE FUNCTION public.marketplace_require_developer_agreement()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.marketplace_developer_agreement_acceptances a
    WHERE a.user_id=NEW.dev_id AND a.agreement_version='dev-marketplace-v1-2026-12-09'
  ) THEN
    RAISE EXCEPTION 'Aceite o Acordo de Desenvolvedor atual antes de enviar um produto' USING ERRCODE='42501';
  END IF;
  RETURN NEW;
END
$$;
ALTER FUNCTION public.marketplace_require_developer_agreement() OWNER TO postgres;
REVOKE ALL ON FUNCTION public.marketplace_require_developer_agreement() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER marketplace_require_developer_agreement_before_insert
  BEFORE INSERT ON public.marketplace_templates
  FOR EACH ROW EXECUTE FUNCTION public.marketplace_require_developer_agreement();

-- Private moderation ledger and current publication hold state.
CREATE TABLE public.marketplace_template_removals (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  template_id uuid NOT NULL,
  developer_id uuid NOT NULL,
  template_name text NOT NULL,
  removed_by uuid NOT NULL,
  reason text NOT NULL CHECK (char_length(reason) BETWEEN 10 AND 1000),
  removed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX marketplace_template_removals_developer_time_idx
  ON public.marketplace_template_removals(developer_id, removed_at DESC);
CREATE TABLE public.marketplace_developer_moderation (
  user_id uuid PRIMARY KEY,
  removed_project_count integer NOT NULL DEFAULT 0 CHECK (removed_project_count >= 0),
  publishing_suspended boolean NOT NULL DEFAULT false,
  review_required boolean NOT NULL DEFAULT false,
  last_removal_at timestamptz,
  reviewed_at timestamptz,
  reviewed_by uuid,
  review_notes text CHECK (review_notes IS NULL OR char_length(review_notes) BETWEEN 10 AND 1000),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.marketplace_template_removals OWNER TO postgres;
ALTER TABLE public.marketplace_developer_moderation OWNER TO postgres;
ALTER TABLE public.marketplace_template_removals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketplace_developer_moderation ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.marketplace_template_removals FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON public.marketplace_developer_moderation FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.marketplace_template_removals TO service_role;
GRANT SELECT ON public.marketplace_developer_moderation TO authenticated, service_role;
CREATE POLICY marketplace_developer_moderation_own_read
  ON public.marketplace_developer_moderation
  FOR SELECT TO authenticated USING ((SELECT auth.uid()) IS NOT NULL AND user_id = (SELECT auth.uid()));

-- The admin removal is atomic: status change, immutable event, strike count,
-- publishing hold and notifications either all succeed or none do.
CREATE FUNCTION public.admin_remove_marketplace_template(p_template_id uuid, p_actor uuid, p_reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_template public.marketplace_templates;
  v_count integer;
  v_prior_count integer;
  v_new_review boolean;
  v_suspended boolean;
  v_review_required boolean;
BEGIN
  IF p_template_id IS NULL OR p_actor IS NULL OR p_reason IS NULL
     OR char_length(trim(p_reason)) NOT BETWEEN 10 AND 1000 THEN
    RAISE EXCEPTION 'Remoção inválida' USING ERRCODE='22023';
  END IF;
  SELECT * INTO v_template FROM public.marketplace_templates
    WHERE id=p_template_id AND status='approved' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Este produto não está mais publicado' USING ERRCODE='22023'; END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(v_template.dev_id::text, 817));
  SELECT count(DISTINCT template_id)::integer INTO v_prior_count
    FROM public.marketplace_template_removals WHERE developer_id=v_template.dev_id;
  UPDATE public.marketplace_templates SET status='removed', updated_at=now()
    WHERE id=p_template_id AND status='approved';
  IF NOT FOUND THEN RAISE EXCEPTION 'Este produto não está mais publicado' USING ERRCODE='22023'; END IF;

  INSERT INTO public.marketplace_template_removals(template_id, developer_id, template_name, removed_by, reason)
    VALUES(p_template_id, v_template.dev_id, v_template.name, p_actor, trim(p_reason));
  SELECT count(DISTINCT template_id)::integer INTO v_count
    FROM public.marketplace_template_removals WHERE developer_id=v_template.dev_id;
  v_new_review := v_count >= 2 AND v_count > v_prior_count;

  INSERT INTO public.marketplace_developer_moderation AS current_moderation (
    user_id, removed_project_count, publishing_suspended, review_required, last_removal_at, reviewed_at, reviewed_by, review_notes, updated_at
  ) VALUES (
    v_template.dev_id, v_count, v_new_review, v_new_review, now(), NULL, NULL, NULL, now()
  ) ON CONFLICT(user_id) DO UPDATE SET
    removed_project_count=EXCLUDED.removed_project_count,
    publishing_suspended=current_moderation.publishing_suspended OR EXCLUDED.publishing_suspended,
    review_required=current_moderation.review_required OR EXCLUDED.review_required,
    last_removal_at=EXCLUDED.last_removal_at,
    reviewed_at=CASE WHEN EXCLUDED.review_required THEN NULL ELSE current_moderation.reviewed_at END,
    reviewed_by=CASE WHEN EXCLUDED.review_required THEN NULL ELSE current_moderation.reviewed_by END,
    review_notes=CASE WHEN EXCLUDED.review_required THEN NULL ELSE current_moderation.review_notes END,
    updated_at=now()
  RETURNING publishing_suspended, review_required INTO v_suspended, v_review_required;

  IF v_suspended THEN
    UPDATE public.marketplace_seller_authorizations
      SET active=false, updated_by=p_actor, updated_at=now()
      WHERE user_id=v_template.dev_id AND active=true;
  END IF;
  INSERT INTO public.notifications(user_id, type, title, content)
    VALUES (
      v_template.dev_id, 'error', 'Produto removido do Marketplace: ' || v_template.name,
      trim(p_reason) || CASE WHEN v_review_required
        THEN E'\n\nA publicação de novos produtos está suspensa enquanto um administrador revisa o caso.'
        ELSE '' END
    );

  RETURN jsonb_build_object(
    'template_id', p_template_id,
    'status', 'removed',
    'removed_project_count', v_count,
    'publishing_suspended', v_suspended,
    'review_required', v_review_required
  );
END
$$;
ALTER FUNCTION public.admin_remove_marketplace_template(uuid,uuid,text) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.admin_remove_marketplace_template(uuid,uuid,text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_remove_marketplace_template(uuid,uuid,text) TO service_role;

CREATE FUNCTION public.review_marketplace_developer_moderation(p_user uuid, p_actor uuid, p_action text, p_notes text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_row public.marketplace_developer_moderation;
BEGIN
  IF p_user IS NULL OR p_actor IS NULL OR p_action IS NULL OR p_action NOT IN ('restore', 'keep_suspended')
     OR p_notes IS NULL OR char_length(trim(p_notes)) NOT BETWEEN 10 AND 1000 THEN
    RAISE EXCEPTION 'Revisão inválida' USING ERRCODE='22023';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(p_user::text, 817));
  SELECT * INTO v_row FROM public.marketplace_developer_moderation WHERE user_id=p_user FOR UPDATE;
  IF NOT FOUND OR NOT (v_row.review_required OR v_row.publishing_suspended) THEN
    RAISE EXCEPTION 'Não há suspensão de publicação para revisar' USING ERRCODE='22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id=p_user AND role='developer') THEN
    RAISE EXCEPTION 'Perfil de desenvolvedor não encontrado' USING ERRCODE='22023';
  END IF;
  UPDATE public.marketplace_developer_moderation SET
    publishing_suspended=(p_action='keep_suspended'), review_required=false,
    reviewed_at=now(), reviewed_by=p_actor, review_notes=trim(p_notes), updated_at=now()
    WHERE user_id=p_user;
  IF p_action='restore' THEN
    INSERT INTO public.marketplace_seller_authorizations(user_id, active, granted_by, granted_at, updated_by, updated_at)
      VALUES(p_user, true, p_actor, now(), p_actor, now())
      ON CONFLICT(user_id) DO UPDATE SET active=true, updated_by=p_actor, updated_at=now();
  ELSE
    UPDATE public.marketplace_seller_authorizations SET active=false, updated_by=p_actor, updated_at=now()
      WHERE user_id=p_user AND active=true;
  END IF;
  INSERT INTO public.notifications(user_id, type, title, content)
    VALUES(p_user, 'success', 'Revisão de publicação concluída', trim(p_notes));
END
$$;
ALTER FUNCTION public.review_marketplace_developer_moderation(uuid,uuid,text,text) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.review_marketplace_developer_moderation(uuid,uuid,text,text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.review_marketplace_developer_moderation(uuid,uuid,text,text) TO service_role;

-- Extend the existing marketplace state constraint only for the admin-managed
-- removal status. Products remain recoverable; no account/project deletion runs.
ALTER TABLE public.marketplace_templates DROP CONSTRAINT marketplace_templates_status_check;
ALTER TABLE public.marketplace_templates ADD CONSTRAINT marketplace_templates_status_check
  CHECK (status = ANY (ARRAY['pending'::text, 'approved'::text, 'rejected'::text, 'removed'::text]));

-- Keep the established seller request contract, but require consent first.
CREATE OR REPLACE FUNCTION public.request_marketplace_seller_access()
RETURNS public.marketplace_seller_requests
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_user uuid := auth.uid(); v_chat public.chats; v_row public.marketplace_seller_requests;
BEGIN
  IF v_user IS NULL OR coalesce((auth.jwt()->>'is_anonymous')::boolean,false)
     OR NOT EXISTS (SELECT 1 FROM public.profiles WHERE id=v_user AND role='developer') THEN
    RAISE EXCEPTION 'Conta de desenvolvedor necessária' USING ERRCODE='42501';
  END IF;
  IF EXISTS (SELECT 1 FROM public.marketplace_developer_moderation WHERE user_id=v_user AND publishing_suspended) THEN
    RAISE EXCEPTION 'Publicação suspensa; aguarde ou solicite revisão administrativa' USING ERRCODE='42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.marketplace_developer_agreement_acceptances
      WHERE user_id=v_user AND agreement_version='dev-marketplace-v1-2026-12-09') THEN
    RAISE EXCEPTION 'Aceite o Acordo de Desenvolvedor atual antes de solicitar acesso' USING ERRCODE='42501';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(v_user::text, 817));
  IF public.is_marketplace_seller_authorized() THEN RAISE EXCEPTION 'Conta já autorizada' USING ERRCODE='22023'; END IF;
  SELECT * INTO v_row FROM public.marketplace_seller_requests WHERE user_id=v_user;
  IF FOUND AND v_row.status='pending' THEN RETURN v_row; END IF;
  IF FOUND AND v_row.requested_at > now()-interval '1 minute' THEN
    RAISE EXCEPTION 'Aguarde antes de reenviar o pedido' USING ERRCODE='22023';
  END IF;
  SELECT * INTO v_chat FROM public.ensure_own_chat('support',NULL);
  INSERT INTO public.marketplace_seller_requests(user_id,chat_id)
    VALUES(v_user,v_chat.id)
    ON CONFLICT(user_id) DO UPDATE SET status='pending',feedback=NULL,
      requested_at=now(),reviewed_at=NULL,reviewed_by=NULL,chat_id=excluded.chat_id
    RETURNING * INTO v_row;
  RETURN v_row;
END
$$;
ALTER FUNCTION public.request_marketplace_seller_access() OWNER TO postgres;
REVOKE ALL ON FUNCTION public.request_marketplace_seller_access() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.request_marketplace_seller_access() TO authenticated;

DO $postflight$ BEGIN
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid='public.marketplace_developer_agreement_acceptances'::regclass)
     OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid='public.marketplace_template_removals'::regclass)
     OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid='public.marketplace_developer_moderation'::regclass)
     OR NOT has_function_privilege('authenticated','public.accept_marketplace_developer_agreement(text)','EXECUTE')
     OR has_function_privilege('anon','public.accept_marketplace_developer_agreement(text)','EXECUTE')
     OR has_function_privilege('authenticated','public.admin_remove_marketplace_template(uuid,uuid,text)','EXECUTE')
     OR NOT has_function_privilege('service_role','public.admin_remove_marketplace_template(uuid,uuid,text)','EXECUTE')
     OR has_function_privilege('authenticated','public.review_marketplace_developer_moderation(uuid,uuid,text,text)','EXECUTE')
     OR NOT has_function_privilege('service_role','public.review_marketplace_developer_moderation(uuid,uuid,text,text)','EXECUTE')
     OR NOT has_function_privilege('authenticated','public.request_marketplace_seller_access()','EXECUTE')
     OR (SELECT pg_get_constraintdef(oid) FROM pg_constraint
         WHERE conrelid='public.marketplace_templates'::regclass AND conname='marketplace_templates_status_check')
         NOT ILIKE '%removed%' THEN
    RAISE EXCEPTION 'Legal/moderation postflight failed; inspect catalog and do not replay this candidate';
  END IF;
END $postflight$;

COMMIT;

