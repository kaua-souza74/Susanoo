-- CANDIDATA DIRECIONADA. NÃO APLICADA NO SUPABASE REMOTO.
-- Preserva as imagens existentes em profiles e reduz somente os metadados
-- da conta alvo. Não altera senha, role, app_metadata, RLS ou grants.
-- Adiciona profiles.banner_url: revalidar fingerprints das demais candidatas
-- antes de qualquer rollout combinado. Não executar em lote com elas.
BEGIN;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS banner_url text;
DO $recovery$
DECLARE
  target_id constant uuid := 'f981bed8-1965-478b-84d1-c7de041731dc';
  metadata jsonb;
  cleaned jsonb;
  profile_avatar text;
  profile_banner text;
BEGIN
  SELECT raw_user_meta_data INTO metadata FROM auth.users WHERE id=target_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Conta alvo ausente'; END IF;
  SELECT avatar_url,banner_url INTO profile_avatar,profile_banner
    FROM public.profiles WHERE id=target_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Perfil alvo ausente'; END IF;
  IF coalesce(metadata->>'avatar_url','') NOT LIKE 'data:image/%'
     OR coalesce(metadata->>'banner_url','') NOT LIKE 'data:image/%' THEN
    RAISE EXCEPTION 'As imagens legadas esperadas não foram encontradas. Reavaliar sem modificar dados';
  END IF;
  IF nullif(profile_avatar,'') IS NOT NULL AND profile_avatar IS DISTINCT FROM metadata->>'avatar_url' THEN
    RAISE EXCEPTION 'Foto do perfil diverge. Não sobrescrever';
  END IF;
  IF nullif(profile_banner,'') IS NOT NULL AND profile_banner IS DISTINCT FROM metadata->>'banner_url' THEN
    RAISE EXCEPTION 'Banner do perfil diverge. Não sobrescrever';
  END IF;
  cleaned := metadata - 'avatar_url' - 'banner_url';
  IF octet_length(cleaned::text)>6000 THEN RAISE EXCEPTION 'Outros metadados ainda excedem o limite'; END IF;
  UPDATE public.profiles SET avatar_url=metadata->>'avatar_url',banner_url=metadata->>'banner_url'
    WHERE id=target_id;
  UPDATE auth.users SET raw_user_meta_data=cleaned,updated_at=now() WHERE id=target_id;
  IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=target_id
    AND avatar_url=metadata->>'avatar_url' AND banner_url=metadata->>'banner_url') THEN
    RAISE EXCEPTION 'Preservação das imagens não confirmada';
  END IF;
END $recovery$;
-- Resultado agregado, sem imagens, tokens ou credenciais.
SELECT octet_length(raw_user_meta_data::text) AS remaining_metadata_bytes
FROM auth.users WHERE id='f981bed8-1965-478b-84d1-c7de041731dc';
COMMIT;

-- Após execução autorizada e validada: fazer novo login para emitir token novo.
-- Tokens emitidos anteriormente não encolhem ao atualizar a conta.
-- Rollback operacional: não recolocar base64 no Auth (reintroduziria o 431).
-- As imagens originais ficam preservadas em profiles, sem exclusões.
