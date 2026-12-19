-- Pacote de segurança: cobrança dupla, limite de tentativas, avaliações verificadas e permissões.

-- 1. Limite de tentativas de pagamento por conta. Só o servidor usa.
create table if not exists public.payment_attempts (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  method text not null check (method in ('pix', 'card')),
  created_at timestamptz not null default now()
);
create index if not exists payment_attempts_user_idx on public.payment_attempts (user_id, method, created_at desc);
alter table public.payment_attempts enable row level security;
revoke all on table public.payment_attempts from public, anon, authenticated;
grant all on table public.payment_attempts to service_role;

create or replace function public.register_payment_attempt(p_user uuid, p_method text)
returns boolean language plpgsql security definer set search_path to '' as $$
declare
  v_hour integer;
  v_day integer;
begin
  perform pg_advisory_xact_lock(hashtextextended('payment_attempt:' || p_user::text, 0));
  delete from public.payment_attempts where user_id = p_user and created_at < now() - interval '2 days';
  select count(*) filter (where created_at > now() - interval '1 hour'), count(*)
    into v_hour, v_day
    from public.payment_attempts
    where user_id = p_user and method = p_method and created_at > now() - interval '1 day';
  if v_hour >= (case p_method when 'card' then 8 else 15 end)
     or v_day >= (case p_method when 'card' then 20 else 40 end) then
    return false;
  end if;
  insert into public.payment_attempts (user_id, method) values (p_user, p_method);
  return true;
end $$;
revoke all on function public.register_payment_attempt(uuid, text) from public, anon, authenticated;
grant execute on function public.register_payment_attempt(uuid, text) to service_role;

-- 2. Um pagamento por vez para o mesmo comprador e o mesmo site.
create table if not exists public.marketplace_checkout_locks (
  buyer_id uuid not null references auth.users(id) on delete cascade,
  template_id uuid not null references public.marketplace_templates(id) on delete cascade,
  payment_order_id uuid not null references public.payment_orders(id) on delete cascade,
  claimed_at timestamptz not null default now(),
  primary key (buyer_id, template_id)
);
create index if not exists marketplace_checkout_locks_order_idx on public.marketplace_checkout_locks (payment_order_id);
create index if not exists marketplace_checkout_locks_template_idx on public.marketplace_checkout_locks (template_id);
alter table public.marketplace_checkout_locks enable row level security;
revoke all on table public.marketplace_checkout_locks from public, anon, authenticated;
grant all on table public.marketplace_checkout_locks to service_role;

-- Devolve os pedidos que impedem a cobrança. Lista vazia = a reserva é deste pedido.
create or replace function public.claim_marketplace_checkout(p_order uuid)
returns setof uuid language plpgsql security definer set search_path to '' as $$
declare
  v_buyer uuid;
  v_blockers uuid[];
begin
  select user_id into v_buyer from public.payment_orders where id = p_order;
  if v_buyer is null then raise exception 'Pedido inexistente' using errcode = 'P0002'; end if;
  perform pg_advisory_xact_lock(hashtextextended('marketplace_checkout:' || v_buyer::text, 0));

  select array_agg(distinct o.id) into v_blockers
  from public.payment_order_items i
  join public.marketplace_checkout_locks l on l.buyer_id = v_buyer and l.template_id = i.template_id
  join public.payment_orders o on o.id = l.payment_order_id
  where i.payment_order_id = p_order
    and o.id <> p_order
    and (
      -- Pago de verdade (pedido de teste, ORDTST, não segura uma compra real).
      (o.status = 'approved' and coalesce(o.provider_order_id, '') not like 'ORDTST%')
      -- Em aberto no Mercado Pago, ou sendo criado agora.
      or (o.status = 'pending' and (o.provider_order_id is not null or l.claimed_at > now() - interval '2 minutes'))
    );
  if v_blockers is not null then
    return query select unnest(v_blockers);
    return;
  end if;

  insert into public.marketplace_checkout_locks (buyer_id, template_id, payment_order_id)
  select v_buyer, i.template_id, p_order
  from public.payment_order_items i
  where i.payment_order_id = p_order and i.template_id is not null
  on conflict (buyer_id, template_id)
  do update set payment_order_id = excluded.payment_order_id, claimed_at = now();
end $$;
revoke all on function public.claim_marketplace_checkout(uuid) from public, anon, authenticated;
grant execute on function public.claim_marketplace_checkout(uuid) to service_role;

-- 3. Avaliação só de quem comprou ou tem projeto, uma por alvo, com o nome do perfil.
create or replace function public.can_review(p_project uuid, p_developer uuid, p_template uuid)
returns boolean language sql stable security definer set search_path to '' as $$
  select (select auth.uid()) is not null and num_nonnulls(p_project, p_developer, p_template) = 1 and case
    when p_template is not null then exists (
      select 1 from public.marketplace_purchases m
      where m.buyer_id = (select auth.uid()) and m.template_id = p_template and m.status = 'completed')
    when p_developer is not null then p_developer <> (select auth.uid()) and (
      exists (
        select 1 from public.marketplace_purchases m
        where m.buyer_id = (select auth.uid()) and m.dev_id = p_developer and m.status = 'completed')
      or exists (
        select 1 from public.projects p
        where p.client_id = (select auth.uid()) and p.developer_id = p_developer and p.status is distinct from 'cancelado'))
    else exists (
      select 1 from public.projects p
      where p.id = p_project and p.client_id = (select auth.uid()) and p.status is distinct from 'cancelado')
  end;
$$;
revoke all on function public.can_review(uuid, uuid, uuid) from public, anon;
grant execute on function public.can_review(uuid, uuid, uuid) to authenticated, service_role;

drop policy if exists reviews_verified_buyer on public.reviews;
create policy reviews_verified_buyer on public.reviews as restrictive for insert to authenticated
  with check (public.can_review(project_id, developer_id, template_id));

create unique index if not exists reviews_one_per_template on public.reviews (user_id, template_id) where template_id is not null;
create unique index if not exists reviews_one_per_developer on public.reviews (user_id, developer_id) where developer_id is not null;
create unique index if not exists reviews_one_per_project on public.reviews (user_id, project_id) where project_id is not null;

create or replace function public.reviews_set_author_name()
returns trigger language plpgsql security definer set search_path to '' as $$
begin
  new.user_name := coalesce((select nullif(trim(p.name), '') from public.profiles p where p.id = new.user_id), 'Cliente');
  new.comment := left(new.comment, 1000);
  return new;
end $$;
revoke all on function public.reviews_set_author_name() from public, anon, authenticated;
drop trigger if exists reviews_set_author_name on public.reviews;
create trigger reviews_set_author_name before insert on public.reviews
  for each row execute function public.reviews_set_author_name();

-- 4. Pelo navegador, cliente e desenvolvedor só pedem a linha do tempo. O resto passa pelo servidor.
create or replace function public.guard_project_browser_writes()
returns trigger language plpgsql set search_path to '' as $$
begin
  if current_user not in ('anon', 'authenticated') then return new; end if;
  if tg_op = 'INSERT' then
    if coalesce(new.show_in_gallery, false) then
      raise exception 'A vitrine é definida pela equipe Susanoo' using errcode = '42501';
    end if;
    return new;
  end if;
  if (to_jsonb(new) - 'timeline_requested' - 'updated_at') is distinct from (to_jsonb(old) - 'timeline_requested' - 'updated_at') then
    raise exception 'Este campo do projeto só pode ser alterado pelo servidor' using errcode = '42501';
  end if;
  return new;
end $$;
revoke all on function public.guard_project_browser_writes() from public, anon, authenticated;
drop trigger if exists guard_project_browser_writes on public.projects;
create trigger guard_project_browser_writes before insert or update on public.projects
  for each row execute function public.guard_project_browser_writes();
revoke delete on table public.projects from anon, authenticated;

revoke update on table public.custom_site_requests from anon, authenticated;
grant update (chat_id, status, updated_at) on table public.custom_site_requests to authenticated;

-- 5. Permissões sobrando.
revoke all on table public.customization_captures, public.customization_markers from anon, authenticated;
grant select on table public.customization_captures to authenticated;
grant select, insert, update, delete on table public.customization_markers to authenticated;
revoke execute on function public.is_project_member(uuid) from public, anon;

-- 6. Armazenamento: tamanho e tipo de arquivo, e políticas antigas sem uso.
update storage.buckets set file_size_limit = 5242880,
  allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'image/avif'] where id = 'avatars';
update storage.buckets set file_size_limit = 10485760,
  allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'image/avif'] where id = 'teams_media';
-- SVG pode carregar script.
update storage.buckets set allowed_mime_types = array['image/png', 'image/jpeg', 'image/webp', 'application/pdf']
  where id = 'customization_files';
drop policy if exists "Public Upload Chat Attachments" on storage.objects;
drop policy if exists "Public Read Chat Attachments" on storage.objects;
drop policy if exists "Authenticated Upload chat_attachments" on storage.objects;
drop policy if exists "Authenticated Update chat_attachments" on storage.objects;
drop policy if exists "Authenticated Delete chat_attachments" on storage.objects;
