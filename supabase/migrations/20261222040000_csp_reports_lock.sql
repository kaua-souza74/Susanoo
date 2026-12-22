-- Limite diário de 500 combinações valendo mesmo com avisos chegando ao mesmo tempo,
-- e 30 dias contados certo (hoje e os 29 anteriores).
create or replace function public.record_csp_report(p_directive text, p_blocked text, p_page text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.csp_reports where day < current_date - 29;
  update public.csp_reports set hits = hits + 1, last_seen = now()
    where day = current_date and directive = left(p_directive, 200) and blocked = left(p_blocked, 200) and page = left(p_page, 200);
  if found then return; end if;
  -- Uma combinação nova por vez em cada dia: a contagem e a inserção não se cruzam.
  perform pg_advisory_xact_lock(hashtext('csp_reports'), (current_date - date '2000-01-01'));
  -- Outro aviso igual pode ter entrado enquanto este esperava a vez.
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
