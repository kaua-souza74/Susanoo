-- B3: compra estornada ou com chargeback perde o acesso. 'refunded' entra como estado final.
alter table public.marketplace_purchases drop constraint if exists marketplace_purchases_status_check;
alter table public.marketplace_purchases
  add constraint marketplace_purchases_status_check
  check (status in ('pending', 'completed', 'disputed', 'refunded'));

-- B1: o gatilho só vincula o desenvolvedor quando existe compra concluída daquele modelo
-- por aquele cliente. Antes bastava escrever o marcador na descrição do projeto.
create or replace function public.assign_template_developer()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_template uuid;
  v_dev uuid;
begin
  if new.developer_id is not null or new.description is null then return null; end if;
  v_template := (substring(new.description from 'Origem: marketplace_template:([0-9a-fA-F-]{36})\.'))::uuid;
  if v_template is null then return null; end if;
  if not exists (
    select 1 from public.marketplace_purchases mp
    where mp.buyer_id = new.client_id
      and mp.template_id = v_template
      and mp.status = 'completed'
  ) then
    return null;
  end if;
  select dev_id into v_dev from public.marketplace_templates where id = v_template;
  if v_dev is not null and v_dev is distinct from new.client_id then
    update public.projects set developer_id = v_dev where id = new.id and developer_id is null;
  end if;
  return null;
exception when invalid_text_representation then
  return null;
end $function$;

-- Função de gatilho não deve ser chamável por RPC (D-03).
revoke execute on function public.assign_template_developer() from public, anon, authenticated;
