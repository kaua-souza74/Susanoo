-- Site personalizado: o prazo desejado precisa ser de no mínimo 7 dias após a criação do pedido.
-- NOT VALID: não bloqueia pedidos antigos, só novos inserts/updates.
alter table public.custom_site_requests
  drop constraint if exists custom_site_requests_min_deadline;

alter table public.custom_site_requests
  add constraint custom_site_requests_min_deadline
  check (
    desired_deadline is null
    or desired_deadline >= ((created_at at time zone 'America/Sao_Paulo')::date + 7)
  ) not valid;
