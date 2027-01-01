-- 1. Privacidade do chat: a equipe só lê conversa particular quando alguém da conversa chama a Susanoo.
-- 2. Planos mensais (cobrança por Pix, registrada no painel).
-- 3. Pedidos de reembolso feitos pelo próprio site (Decreto 7.962/2013, art. 5º).

-- 1 ─────────────────────────────────────────────────────────────────────────────
create table public.support_calls (
  id uuid primary key default gen_random_uuid(),
  chat_id uuid references public.chats(id) on delete cascade,
  project_id uuid references public.projects(id) on delete cascade,
  opened_by uuid references auth.users(id) on delete set null,
  reason text check (char_length(reason) <= 500),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '30 days',
  closed_at timestamptz,
  closed_by uuid references auth.users(id) on delete set null,
  constraint support_calls_one_target check ((chat_id is not null) <> (project_id is not null))
);
-- No máximo um chamado aberto por conversa.
create unique index support_calls_open_chat on public.support_calls(chat_id) where closed_at is null;
create unique index support_calls_open_project on public.support_calls(project_id) where closed_at is null;
create index support_calls_chat_idx on public.support_calls(chat_id);
create index support_calls_project_idx on public.support_calls(project_id);
create index support_calls_opened_by_idx on public.support_calls(opened_by);
create index support_calls_closed_by_idx on public.support_calls(closed_by);
alter table public.support_calls enable row level security;
revoke all on table public.support_calls from anon, authenticated;
grant select on table public.support_calls to authenticated;
grant select, insert, update, delete on table public.support_calls to service_role;

-- SECURITY DEFINER para não entrar em ciclo com as políticas de chats. Só responde "sim" para admin.
create function public.admin_called_to(p_chat uuid, p_project uuid) returns boolean
language sql stable security definer set search_path to '' as $$
  select public.is_susanoo_admin() and exists (
    select 1 from public.support_calls s
    where s.closed_at is null and s.expires_at > now()
      and ((p_chat is not null and s.chat_id = p_chat) or (p_project is not null and s.project_id = p_project))
  );
$$;
revoke all on function public.admin_called_to(uuid, uuid) from public, anon;
grant execute on function public.admin_called_to(uuid, uuid) to authenticated, service_role;

create or replace function public.can_read_susanoo_context(p_chat uuid, p_project uuid) returns boolean
language sql stable set search_path to '' as $$
  select (p_chat is not null) <> (p_project is not null) and (
    (p_chat is not null and exists (select 1 from public.chats c where c.id = p_chat and (
      c.user_id = auth.uid()
      or coalesce(c.participants, '{}'::uuid[]) @> array[auth.uid()]
      or (c.type in ('support', 'group') and public.is_susanoo_admin()))))
    or (p_project is not null and exists (select 1 from public.projects p where p.id = p_project and (
      p.client_id = auth.uid()
      or p.developer_id = auth.uid()
      -- Projeto sem desenvolvedor é feito pela própria Susanoo: a conversa é com a equipe.
      or (p.developer_id is null and public.is_susanoo_admin()))))
    or public.admin_called_to(p_chat, p_project)
  );
$$;

alter policy functional_chats_read_member on public.chats using (
  user_id = (select auth.uid())
  or coalesce(participants, '{}'::uuid[]) @> array[(select auth.uid())]
  or ((select public.is_susanoo_admin()) and (type in ('support', 'group') or public.admin_called_to(id, null)))
);

create policy "members read support calls" on public.support_calls for select to authenticated
  using (public.can_read_susanoo_context(chat_id, project_id));

-- 2 ─────────────────────────────────────────────────────────────────────────────
create table public.site_plans (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  client_id uuid not null references auth.users(id) on delete cascade,
  plan text not null check (plan in ('no_ar', 'cuidado', 'completo')),
  price_cents integer not null check (price_cents > 0),
  started_on date not null,
  paid_until date not null,
  off_air boolean not null default false,
  domain_cost_cents integer not null default 0 check (domain_cost_cents between 0 and 100000),
  domain_paid_on date,
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  constraint site_plans_domain_date check (domain_cost_cents = 0 or domain_paid_on is not null)
);
create unique index site_plans_one_active on public.site_plans(project_id) where cancelled_at is null;
create index site_plans_project_idx on public.site_plans(project_id);
create index site_plans_client_idx on public.site_plans(client_id);

create table public.site_plan_payments (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.site_plans(id) on delete cascade,
  amount_cents integer not null check (amount_cents > 0),
  months integer not null check (months between 1 and 12),
  paid_on date not null,
  previous_paid_until date not null,
  recorded_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  -- Evita registrar o mesmo Pix duas vezes com um clique duplo.
  unique (plan_id, paid_on)
);
create index site_plan_payments_recorded_by_idx on public.site_plan_payments(recorded_by);

create table public.site_plan_adjustments (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.site_plans(id) on delete cascade,
  description text not null check (char_length(description) between 3 and 300),
  done_on date not null,
  recorded_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index site_plan_adjustments_plan_idx on public.site_plan_adjustments(plan_id, done_on);
create index site_plan_adjustments_recorded_by_idx on public.site_plan_adjustments(recorded_by);

alter table public.site_plans enable row level security;
alter table public.site_plan_payments enable row level security;
alter table public.site_plan_adjustments enable row level security;
revoke all on table public.site_plans, public.site_plan_payments, public.site_plan_adjustments from anon, authenticated;
grant select on table public.site_plans, public.site_plan_adjustments to authenticated;
grant select, insert, update, delete on table public.site_plans, public.site_plan_payments, public.site_plan_adjustments to service_role;

create policy "clients read own plan" on public.site_plans for select to authenticated
  using (client_id = (select auth.uid()));
create policy "clients read own adjustments" on public.site_plan_adjustments for select to authenticated
  using (exists (select 1 from public.site_plans p where p.id = plan_id and p.client_id = (select auth.uid())));

-- Registra o Pix e estende a data paga de uma vez só. Depois de um atraso, conta a partir do dia do pagamento.
create function public.record_site_plan_payment(p_plan uuid, p_paid_on date, p_months integer, p_admin uuid) returns public.site_plans
language plpgsql set search_path to '' as $$
declare v_plan public.site_plans;
begin
  select * into v_plan from public.site_plans where id = p_plan and cancelled_at is null for update;
  if not found then raise exception 'PLAN_NOT_FOUND'; end if;
  insert into public.site_plan_payments(plan_id, amount_cents, months, paid_on, previous_paid_until, recorded_by)
    values (p_plan, v_plan.price_cents * p_months, p_months, p_paid_on, v_plan.paid_until, p_admin);
  update public.site_plans
    set paid_until = (greatest(paid_until, p_paid_on) + make_interval(months => p_months))::date, off_air = false
    where id = p_plan returning * into v_plan;
  return v_plan;
end $$;

create function public.undo_site_plan_payment(p_plan uuid) returns public.site_plans
language plpgsql set search_path to '' as $$
declare v_plan public.site_plans; v_payment public.site_plan_payments;
begin
  perform 1 from public.site_plans where id = p_plan for update;
  select * into v_payment from public.site_plan_payments where plan_id = p_plan order by created_at desc, id desc limit 1;
  if not found then raise exception 'PAYMENT_NOT_FOUND'; end if;
  delete from public.site_plan_payments where id = v_payment.id;
  update public.site_plans set paid_until = v_payment.previous_paid_until where id = p_plan returning * into v_plan;
  return v_plan;
end $$;
revoke all on function public.record_site_plan_payment(uuid, date, integer, uuid), public.undo_site_plan_payment(uuid) from public, anon, authenticated;
grant execute on function public.record_site_plan_payment(uuid, date, integer, uuid), public.undo_site_plan_payment(uuid) to service_role;

-- 3 ─────────────────────────────────────────────────────────────────────────────
create table public.refund_requests (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references public.projects(id) on delete set null,
  project_name text not null,
  user_id uuid references auth.users(id) on delete set null,
  reason text check (char_length(reason) <= 1000),
  status text not null default 'requested' check (status in ('requested', 'refunded', 'refused')),
  answer text check (char_length(answer) <= 1000),
  created_at timestamptz not null default now(),
  answered_at timestamptz,
  answered_by uuid references auth.users(id) on delete set null,
  constraint refund_requests_refusal_has_reason check (status <> 'refused' or coalesce(char_length(answer), 0) >= 10)
);
create unique index refund_requests_one_open on public.refund_requests(project_id) where status = 'requested';
create index refund_requests_project_idx on public.refund_requests(project_id);
create index refund_requests_user_idx on public.refund_requests(user_id);
create index refund_requests_answered_by_idx on public.refund_requests(answered_by);
alter table public.refund_requests enable row level security;
revoke all on table public.refund_requests from anon, authenticated;
grant select on table public.refund_requests to authenticated;
grant select, insert, update, delete on table public.refund_requests to service_role;
create policy "people read own refund requests" on public.refund_requests for select to authenticated
  using (user_id = (select auth.uid()));

-- 4. Acordo do desenvolvedor, versão 2 ─────────────────────────────────────────
-- Aceita as duas versões para não travar quem já assinou a primeira; a tela pede a nova.
alter table public.marketplace_developer_agreement_acceptances
  drop constraint marketplace_developer_agreement_accepta_agreement_version_check,
  add constraint marketplace_developer_agreement_accepta_agreement_version_check
    check (agreement_version in ('dev-marketplace-v1-2026-12-09', 'dev-marketplace-v2-2026-12-31'));

do $$
declare v_name text; v_source text; v_new text;
begin
  foreach v_name in array array['accept_marketplace_developer_agreement(text)', 'marketplace_require_developer_agreement()', 'request_marketplace_seller_access()'] loop
    v_source := pg_get_functiondef(('public.' || v_name)::regprocedure);
    v_new := replace(v_source, 'p_agreement_version IS DISTINCT FROM ''dev-marketplace-v1-2026-12-09''',
      'coalesce(p_agreement_version, '''') NOT IN (''dev-marketplace-v1-2026-12-09'', ''dev-marketplace-v2-2026-12-31'')');
    v_new := replace(v_new, 'agreement_version=''dev-marketplace-v1-2026-12-09''',
      'agreement_version IN (''dev-marketplace-v1-2026-12-09'', ''dev-marketplace-v2-2026-12-31'')');
    if v_new = v_source then raise exception 'Agreement version not found in %', v_name; end if;
    execute v_new;
  end loop;
end $$;
