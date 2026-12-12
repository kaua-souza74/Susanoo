-- Ajustes de performance apontados pelo advisor do Supabase (sem mudança de regra de acesso).
-- 1) RLS: envolver auth.uid() em (select ...) para o Postgres calcular uma vez por consulta,
--    e não uma vez por linha. A lógica de cada política é a mesma.
-- 2) Índices nas chaves estrangeiras que não tinham índice de cobertura.

-- ---------- 1) RLS: auth.uid() -> (select auth.uid()) ----------

ALTER POLICY "Usuários autenticados podem publicar avaliações" ON public.reviews
  WITH CHECK ((select auth.uid()) = user_id);

ALTER POLICY "Usuários podem apagar suas próprias avaliações" ON public.reviews
  USING ((select auth.uid()) = user_id);

ALTER POLICY projects_select_policy ON public.projects
  USING ((show_in_gallery = true) OR ((select auth.uid()) IS NOT NULL AND ((client_id = (select auth.uid())) OR (developer_id = (select auth.uid())))));

ALTER POLICY projects_insert_policy ON public.projects
  WITH CHECK ((client_id = (select auth.uid())) AND (developer_id IS NULL));

ALTER POLICY projects_update_policy ON public.projects
  USING ((client_id = (select auth.uid())) OR (developer_id = (select auth.uid())))
  WITH CHECK ((client_id = (select auth.uid())) OR (developer_id = (select auth.uid())));

ALTER POLICY projects_delete_policy ON public.projects
  USING (client_id = (select auth.uid()));

ALTER POLICY "authors delete markers" ON public.customization_markers
  USING ((author_id = (select auth.uid())) OR is_susanoo_admin());

ALTER POLICY "members add markers" ON public.customization_markers
  WITH CHECK ((author_id = (select auth.uid())) AND is_project_member(project_id) AND (EXISTS (
    SELECT 1 FROM customization_captures c
    WHERE c.id = customization_markers.capture_id AND c.project_id = customization_markers.project_id)));

ALTER POLICY profiles_select_own ON public.profiles
  USING ((select auth.uid()) = id);

ALTER POLICY profiles_update_own ON public.profiles
  USING ((select auth.uid()) = id)
  WITH CHECK ((select auth.uid()) = id);

-- ---------- 2) Índices de chaves estrangeiras ----------

CREATE INDEX IF NOT EXISTS idx_cart_items_project_id ON public.cart_items (project_id);
CREATE INDEX IF NOT EXISTS idx_client_interests_user_id ON public.client_interests (user_id);
CREATE INDEX IF NOT EXISTS idx_custom_site_requests_chat_id ON public.custom_site_requests (chat_id);
CREATE INDEX IF NOT EXISTS idx_customization_markers_author_id ON public.customization_markers (author_id);
CREATE INDEX IF NOT EXISTS idx_customization_markers_capture_id ON public.customization_markers (capture_id);
CREATE INDEX IF NOT EXISTS idx_likes_project_id ON public.likes (project_id);
CREATE INDEX IF NOT EXISTS idx_likes_template_id ON public.likes (template_id);
CREATE INDEX IF NOT EXISTS idx_marketplace_seller_authorizations_granted_by ON public.marketplace_seller_authorizations (granted_by);
CREATE INDEX IF NOT EXISTS idx_marketplace_seller_authorizations_updated_by ON public.marketplace_seller_authorizations (updated_by);
CREATE INDEX IF NOT EXISTS idx_marketplace_seller_requests_chat_id ON public.marketplace_seller_requests (chat_id);
CREATE INDEX IF NOT EXISTS idx_marketplace_seller_requests_reviewed_by ON public.marketplace_seller_requests (reviewed_by);
CREATE INDEX IF NOT EXISTS idx_notifications_user_id ON public.notifications (user_id);
CREATE INDEX IF NOT EXISTS idx_payment_order_items_dev_id ON public.payment_order_items (dev_id);
CREATE INDEX IF NOT EXISTS idx_payment_order_items_template_id ON public.payment_order_items (template_id);
CREATE INDEX IF NOT EXISTS idx_reviews_developer_id ON public.reviews (developer_id);
CREATE INDEX IF NOT EXISTS idx_reviews_project_id ON public.reviews (project_id);
CREATE INDEX IF NOT EXISTS idx_reviews_user_id ON public.reviews (user_id);
CREATE INDEX IF NOT EXISTS idx_tasks_project_id ON public.tasks (project_id);
CREATE INDEX IF NOT EXISTS idx_timeline_steps_project_id ON public.timeline_steps (project_id);
