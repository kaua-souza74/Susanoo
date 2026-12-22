-- Avisos da política de scripts em teste (CSP Report-Only), guardados por 30 dias para
-- decidir quando ela pode passar a bloquear. Sem dados pessoais: só diretiva, origem bloqueada e caminho.
create table public.csp_reports (
  day date not null default current_date,
  directive text not null,
  blocked text not null,
  page text not null,
  hits integer not null default 1,
  last_seen timestamptz not null default now(),
  primary key (day, directive, blocked, page)
);
alter table public.csp_reports enable row level security;
revoke all on table public.csp_reports from anon, authenticated;

-- Agrupa avisos iguais do mesmo dia e limita a 500 combinações por dia, para quem enviar lixo não encher o banco.
create or replace function public.record_csp_report(p_directive text, p_blocked text, p_page text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.csp_reports where day < current_date - 30;
  update public.csp_reports set hits = hits + 1, last_seen = now()
    where day = current_date and directive = left(p_directive, 200) and blocked = left(p_blocked, 200) and page = left(p_page, 200);
  if found then return; end if;
  if (select count(*) from public.csp_reports where day = current_date) >= 500 then return; end if;
  insert into public.csp_reports (directive, blocked, page)
    values (left(p_directive, 200), left(p_blocked, 200), left(p_page, 200))
    on conflict (day, directive, blocked, page) do update set hits = public.csp_reports.hits + 1, last_seen = now();
end;
$$;
revoke all on function public.record_csp_report(text, text, text) from public, anon, authenticated;
grant execute on function public.record_csp_report(text, text, text) to service_role;
