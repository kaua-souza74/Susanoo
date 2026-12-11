-- Liga automaticamente o desenvolvedor do template ao projeto criado pela compra.
-- O cliente cria o projeto com as próprias permissões e não pode escolher o desenvolvedor;
-- quem preenche é o banco, a partir de marketplace_templates.dev_id.

create or replace function public.assign_template_developer()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_template uuid;
  v_dev uuid;
begin
  if new.developer_id is not null or new.description is null then return new; end if;
  v_template := (substring(new.description from 'Origem: marketplace_template:([0-9a-fA-F-]{36})\.'))::uuid;
  if v_template is null then return new; end if;
  select dev_id into v_dev from public.marketplace_templates where id = v_template;
  -- Quem compra o próprio template não vira "desenvolvedor" do próprio pedido.
  if v_dev is not null and v_dev is distinct from new.client_id then new.developer_id := v_dev; end if;
  return new;
exception when invalid_text_representation then
  return new;
end $$;
revoke all on function public.assign_template_developer() from public;

create trigger assign_template_developer before insert on public.projects
for each row execute function public.assign_template_developer();

-- Corrige compras feitas antes desta regra.
update public.projects p set developer_id = t.dev_id
from public.marketplace_templates t
where p.developer_id is null
  and p.description ~ 'Origem: marketplace_template:[0-9a-fA-F-]{36}\.'
  and t.id = (substring(p.description from 'Origem: marketplace_template:([0-9a-fA-F-]{36})\.'))::uuid
  and t.dev_id is distinct from p.client_id;
