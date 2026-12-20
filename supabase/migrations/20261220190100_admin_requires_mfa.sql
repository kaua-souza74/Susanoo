-- O banco também só reconhece admin depois da verificação em duas etapas (aal2).
-- Aplicar junto com a versão do site que pede o segundo fator em /admin/login.
create or replace function public.is_admin()
returns boolean language sql stable set search_path to 'public', 'pg_catalog' as $$
  select coalesce(auth.jwt() ->> 'aal', '') = 'aal2' and (
    coalesce((auth.jwt() -> 'app_metadata' ->> 'is_admin')::boolean, false)
    or coalesce(auth.uid() in ('f981bed8-1965-478b-84d1-c7de041731dc'::uuid, '9f285817-8dfd-48da-a797-c6caeda9906b'::uuid), false)
  );
$$;

create or replace function public.is_susanoo_admin()
returns boolean language sql stable set search_path to '' as $$
  select coalesce(auth.jwt() ->> 'aal', '') = 'aal2' and (
    coalesce(auth.jwt() -> 'app_metadata' ->> 'is_admin', '') = 'true'
    or coalesce(auth.uid() in ('f981bed8-1965-478b-84d1-c7de041731dc'::uuid, '9f285817-8dfd-48da-a797-c6caeda9906b'::uuid), false)
  );
$$;
