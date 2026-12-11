-- CANDIDATE FOR MANUAL APPLY, NOT APPLIED.
-- Current live catalog was reconciled after a partial functional-candidate run.
-- Do not run unless the Dashboard project ref is dgbubqnzzttdkmlnifsa,
-- current_database() is postgres, and the operator adds the approval SET below.
-- This script has no temporary-table dependency. If any error appears, stop and
-- inspect the live catalog before retrying; do not replay after partial DDL.
BEGIN;
-- After verifying the project ref and database in the Supabase Dashboard, add:
-- SET LOCAL susanoo.compatibility.approved_database = 'postgres';
DO $$ BEGIN
  IF current_user <> 'postgres'
     OR current_setting('susanoo.compatibility.approved_database',true) IS DISTINCT FROM current_database() THEN
    RAISE EXCEPTION 'Compatibility target: verify SUSANOO project and approve this database before applying';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
       WHERE n.nspname='public' AND c.relkind IN ('r','p') AND NOT c.relrowsecurity) THEN
    RAISE EXCEPTION 'Public table without RLS remains; reconcile the functional candidate first';
  END IF;
  IF to_regprocedure('public.is_marketplace_seller_authorized()') IS NULL
     OR to_regprocedure('public.ensure_own_chat(text,uuid)') IS NULL
     OR to_regclass('public.marketplace_seller_authorizations') IS NULL
     OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid=to_regclass('public.marketplace_seller_authorizations'))
     OR to_regclass('public.marketplace_seller_requests') IS NOT NULL
     OR to_regprocedure('public.request_marketplace_seller_access()') IS NOT NULL
     OR to_regprocedure('public.review_marketplace_seller_request(uuid,uuid,text,text)') IS NOT NULL THEN
    RAISE EXCEPTION 'Aplicar e validar previamente o contrato funcional de vendedores e suporte';
  END IF;
END $$;

CREATE TABLE public.marketplace_seller_requests (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  chat_id uuid NOT NULL REFERENCES public.chats(id) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','needs_update','approved')),
  feedback text CHECK (char_length(feedback) BETWEEN 1 AND 1000),
  requested_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz,
  reviewed_by uuid REFERENCES auth.users(id) ON DELETE RESTRICT
);
ALTER TABLE public.marketplace_seller_requests OWNER TO postgres;
ALTER TABLE public.marketplace_seller_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.marketplace_seller_requests FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.marketplace_seller_requests TO authenticated, service_role;
CREATE POLICY seller_request_own_read ON public.marketplace_seller_requests
  FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));

CREATE FUNCTION public.request_marketplace_seller_access()
RETURNS public.marketplace_seller_requests LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_user uuid := auth.uid(); v_chat public.chats; v_row public.marketplace_seller_requests;
BEGIN
  IF v_user IS NULL OR coalesce((auth.jwt()->>'is_anonymous')::boolean,false)
     OR NOT EXISTS (SELECT 1 FROM public.profiles WHERE id=v_user AND role='developer') THEN
    RAISE EXCEPTION 'Conta de desenvolvedor necessária' USING ERRCODE='42501';
  END IF;
  -- Perfil developer permite pedir análise, nunca concede autoridade comercial.
  PERFORM pg_advisory_xact_lock(hashtextextended(v_user::text, 817));
  IF public.is_marketplace_seller_authorized() THEN
    RAISE EXCEPTION 'Conta já autorizada' USING ERRCODE='22023';
  END IF;
  SELECT * INTO v_row FROM public.marketplace_seller_requests WHERE user_id=v_user;
  IF FOUND AND v_row.status='pending' THEN RETURN v_row; END IF;
  IF v_row.requested_at > now()-interval '1 minute' THEN
    RAISE EXCEPTION 'Aguarde antes de reenviar o pedido' USING ERRCODE='22023';
  END IF;
  SELECT * INTO v_chat FROM public.ensure_own_chat('support',NULL);
  INSERT INTO public.marketplace_seller_requests(user_id,chat_id)
    VALUES(v_user,v_chat.id)
    ON CONFLICT(user_id) DO UPDATE SET status='pending',feedback=NULL,
      requested_at=now(),reviewed_at=NULL,reviewed_by=NULL,chat_id=excluded.chat_id
    RETURNING * INTO v_row;
  RETURN v_row;
END $$;
ALTER FUNCTION public.request_marketplace_seller_access() OWNER TO postgres;
REVOKE ALL ON FUNCTION public.request_marketplace_seller_access() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.request_marketplace_seller_access() TO authenticated;

-- Somente servidor autorizado: concessão e revisão na mesma transação.
CREATE FUNCTION public.review_marketplace_seller_request(p_user uuid,p_actor uuid,p_action text,p_feedback text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_status text;
BEGIN
  IF p_action NOT IN ('approve','needs_update') OR p_action IS NULL OR p_actor IS NULL THEN
    RAISE EXCEPTION 'Revisão inválida' USING ERRCODE='22023';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(p_user::text,817));
  SELECT status INTO v_status FROM public.marketplace_seller_requests WHERE user_id=p_user FOR UPDATE;
  IF NOT FOUND OR v_status<>'pending' THEN RAISE EXCEPTION 'Pedido não está pendente' USING ERRCODE='22023'; END IF;
  IF p_action='approve' THEN
    IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=p_user AND role='developer') THEN
      RAISE EXCEPTION 'Perfil incompatível' USING ERRCODE='22023';
    END IF;
    INSERT INTO public.marketplace_seller_authorizations(user_id,active,granted_by,updated_by)
      VALUES(p_user,true,p_actor,p_actor)
      ON CONFLICT(user_id) DO UPDATE SET active=true,granted_by=p_actor,updated_by=p_actor,granted_at=now(),updated_at=now();
  ELSE
    IF p_feedback IS NULL OR char_length(trim(p_feedback)) NOT BETWEEN 1 AND 1000 THEN
      RAISE EXCEPTION 'Informe a atualização necessária' USING ERRCODE='22023';
    END IF;
  END IF;
  UPDATE public.marketplace_seller_requests SET
    status=CASE WHEN p_action='approve' THEN 'approved' ELSE 'needs_update' END,
    feedback=CASE WHEN p_action='approve' THEN NULL ELSE trim(p_feedback) END,
    reviewed_at=now(),reviewed_by=p_actor WHERE user_id=p_user;
END $$;
ALTER FUNCTION public.review_marketplace_seller_request(uuid,uuid,text,text) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.review_marketplace_seller_request(uuid,uuid,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.review_marketplace_seller_request(uuid,uuid,text,text) TO service_role;

DO $postflight$ BEGIN
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid='public.marketplace_seller_requests'::regclass)
     OR (SELECT array_agg(polname::text ORDER BY polname) FROM pg_policy WHERE polrelid='public.marketplace_seller_requests'::regclass)
          IS DISTINCT FROM ARRAY['seller_request_own_read']::text[] THEN
    RAISE EXCEPTION 'Seller request postflight: RLS or exact policy set differs';
  END IF;
  IF has_table_privilege('anon','public.marketplace_seller_requests','SELECT')
     OR has_table_privilege('anon','public.marketplace_seller_requests','INSERT')
     OR has_table_privilege('authenticated','public.marketplace_seller_requests','INSERT')
     OR has_table_privilege('authenticated','public.marketplace_seller_requests','UPDATE')
     OR has_table_privilege('authenticated','public.marketplace_seller_requests','DELETE')
     OR NOT has_table_privilege('authenticated','public.marketplace_seller_requests','SELECT') THEN
    RAISE EXCEPTION 'Seller request postflight: unexpected browser table privileges';
  END IF;
  IF NOT (SELECT prosecdef AND proconfig @> ARRAY['search_path=""']::text[] FROM pg_proc WHERE oid='public.request_marketplace_seller_access()'::regprocedure)
     OR NOT (SELECT prosecdef AND proconfig @> ARRAY['search_path=""']::text[] FROM pg_proc WHERE oid='public.review_marketplace_seller_request(uuid,uuid,text,text)'::regprocedure)
     OR has_function_privilege('anon','public.request_marketplace_seller_access()','EXECUTE')
     OR NOT has_function_privilege('authenticated','public.request_marketplace_seller_access()','EXECUTE')
     OR has_function_privilege('authenticated','public.review_marketplace_seller_request(uuid,uuid,text,text)','EXECUTE')
     OR NOT has_function_privilege('service_role','public.review_marketplace_seller_request(uuid,uuid,text,text)','EXECUTE') THEN
    RAISE EXCEPTION 'Seller request postflight: function security or grants differ';
  END IF;
END $postflight$;
COMMIT;
