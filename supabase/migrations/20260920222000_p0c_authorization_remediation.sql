-- ==============================================================================
-- MIGRATION: 20260920222000_p0c_authorization_remediation.sql
-- FASE: P0-C2.2 - Final Pre-Deployment Authorization Remediation
-- MODELO DE AUTORIZAÇÃO: Susanoo Platform (Clients, Developers, Admins, Projects)
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. ESQUEMA: TABELA public.projects
-- Garantir a coluna developer_id (referenciando public.profiles) para vínculo
-- técnico legítimo, além dos índices para filtros de RLS e queries frequentes.
-- ------------------------------------------------------------------------------
ALTER TABLE public.projects 
ADD COLUMN IF NOT EXISTS developer_id UUID REFERENCES public.profiles(id);

-- Índices de suporte a RLS e performance
CREATE INDEX IF NOT EXISTS idx_projects_client_id ON public.projects(client_id);
CREATE INDEX IF NOT EXISTS idx_projects_developer_id ON public.projects(developer_id);

-- ------------------------------------------------------------------------------
-- 2. TABELA public.profiles: ROW LEVEL SECURITY & POLICIES
-- ------------------------------------------------------------------------------
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

-- Limpeza de políticas legadas inseguras
DROP POLICY IF EXISTS "Permitir full access para autenticados" ON public.profiles;
DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles;
DROP POLICY IF EXISTS "profiles_select_own" ON public.profiles;
DROP POLICY IF EXISTS "profiles_update_own" ON public.profiles;

-- 2.1 SELECT: Usuário autenticado visualiza somente seu próprio perfil na tabela base
CREATE POLICY "profiles_select_own"
ON public.profiles
FOR SELECT
TO authenticated
USING (auth.uid() = id);

-- 2.2 UPDATE: Usuário autenticado só pode atualizar seu próprio perfil
CREATE POLICY "profiles_update_own"
ON public.profiles
FOR UPDATE
TO authenticated
USING (auth.uid() = id)
WITH CHECK (auth.uid() = id);

-- 2.3 REGRAS DE GRANTS EM PROFILES (Least Privilege):
-- Revogar privilégios estruturais / desnecessários para anon, authenticated e public
REVOKE TRUNCATE, REFERENCES, TRIGGER ON TABLE public.profiles FROM anon, authenticated, public;
REVOKE INSERT, DELETE ON TABLE public.profiles FROM anon, authenticated;
REVOKE UPDATE ON TABLE public.profiles FROM anon, authenticated;

-- Conceder UPDATE estritamente nas colunas cadastrais autorizadas para edição pessoal.
-- As colunas 'role', 'rating', 'reviews', 'verified', 'id', 'created_at' NÃO são concedidas,
-- bloqueando completamente qualquer tentativa de auto-elevação de privilégio para admin/dev.
GRANT UPDATE (
    name,
    bio,
    location,
    avatar_url,
    skills,
    education,
    likes_private,
    onboarding_completed
) ON TABLE public.profiles TO authenticated;

-- ------------------------------------------------------------------------------
-- 3. VIEW PÚBLICA SEGURA: public.public_profiles
-- Projeção pública controlada para cards de desenvolvedores, feed e marketplace.
-- NÃO expõe: email, likes_private, onboarding_completed.
-- Criada com security_invoker = false (definer) para ser tratada explicitamente
-- como API pública deliberada, permitindo leitura das colunas públicas autorizadas
-- mesmo com a tabela base 'profiles' protegida por RLS.
-- ------------------------------------------------------------------------------
CREATE OR REPLACE VIEW public.public_profiles
WITH (security_invoker = false) AS
SELECT 
    id,
    role,
    name,
    created_at,
    bio,
    location,
    avatar_url,
    skills,
    education,
    rating,
    reviews,
    verified
FROM public.profiles;

-- Princípio de menor privilégio na view pública (somente leitura para anon e authenticated)
REVOKE ALL ON public.public_profiles FROM anon, authenticated, public;
GRANT SELECT ON public.public_profiles TO anon, authenticated;

-- ------------------------------------------------------------------------------
-- 4. TABELA public.projects: ROW LEVEL SECURITY & POLICIES
-- ------------------------------------------------------------------------------
ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;

-- Limpeza de políticas legadas permissivas
DROP POLICY IF EXISTS "Permitir full access para autenticados" ON public.projects;
DROP POLICY IF EXISTS "projects_select_policy" ON public.projects;
DROP POLICY IF EXISTS "projects_insert_policy" ON public.projects;
DROP POLICY IF EXISTS "projects_update_policy" ON public.projects;
DROP POLICY IF EXISTS "projects_delete_policy" ON public.projects;

-- 4.1 SELECT:
-- - Público/Galeria: qualquer usuário (mesmo anon) visualiza projetos publicados (show_in_gallery = true).
-- - Cliente: visualiza todos os seus projetos próprios (client_id = auth.uid()).
-- - Desenvolvedor atribuído: visualiza os projetos onde é o desenvolvedor técnico (developer_id = auth.uid()).
CREATE POLICY "projects_select_policy"
ON public.projects
FOR SELECT
TO public
USING (
    show_in_gallery = true 
    OR (auth.uid() IS NOT NULL AND (client_id = auth.uid() OR developer_id = auth.uid()))
);

-- 4.2 INSERT:
-- - Cliente só pode criar projeto para si mesmo (client_id = auth.uid()).
-- - developer_id DEVE ser NULL no momento da criação pelo cliente comum via Data API pública.
-- - Criação de projetos para terceiros e atribuição de developers para clientes devem ocorrer
--   exclusivamente através de fluxo server-side autorizado (SUPABASE_SECRET_KEY).
CREATE POLICY "projects_insert_policy"
ON public.projects
FOR INSERT
TO authenticated
WITH CHECK (
    client_id = auth.uid()
    AND developer_id IS NULL
);

-- 4.3 UPDATE:
-- - USING: O cliente owner (client_id = auth.uid()) OU o desenvolvedor vinculado (developer_id = auth.uid())
--   podem editar conteúdo autorizado no projeto.
-- - WITH CHECK: Garante que durante o UPDATE o registro permaneça vinculado ao cliente ou desenvolvedor legítimo.
CREATE POLICY "projects_update_policy"
ON public.projects
FOR UPDATE
TO authenticated
USING (
    client_id = auth.uid() 
    OR developer_id = auth.uid()
)
WITH CHECK (
    client_id = auth.uid() 
    OR developer_id = auth.uid()
);

-- 4.4 DELETE:
-- - Apenas o cliente proprietário legítimo (client_id = auth.uid()) pode excluir seu próprio projeto.
-- - Desenvolvedores ou terceiros NÃO podem excluir projetos de clientes via Data API pública.
CREATE POLICY "projects_delete_policy"
ON public.projects
FOR DELETE
TO authenticated
USING (
    client_id = auth.uid()
);

-- 4.5 REGRAS DE GRANTS EM PROJECTS (Least Privilege e Imutabilidade de Ownership):
-- Revogar privilégios perigosos / mutações anônimas
REVOKE TRUNCATE, REFERENCES, TRIGGER ON TABLE public.projects FROM anon, authenticated, public;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.projects FROM anon;

-- Revogar UPDATE geral para authenticated para fechar completamente qualquer adulteração de ownership
REVOKE UPDATE ON TABLE public.projects FROM authenticated;

-- Conceder UPDATE em authenticated EXCLUSIVAMENTE nas colunas de conteúdo editáveis.
-- As colunas de ownership e auditoria: 'client_id', 'developer_id', 'id', 'created_at' NÃO são concedidas.
-- Isso garante no nível do banco (Postgres column-level security) que NEM client NEM developer conseguem
-- alterar client_id para outro cliente ou reatribuir developer_id arbitrariamente.
GRANT UPDATE (
    name,
    description,
    status,
    domain_url,
    is_pinned,
    deploy_url,
    deploy_status,
    last_deploy,
    environment,
    manual_progress,
    cover_url,
    show_in_gallery,
    timeline_requested,
    video_url,
    product_type
) ON TABLE public.projects TO authenticated;
