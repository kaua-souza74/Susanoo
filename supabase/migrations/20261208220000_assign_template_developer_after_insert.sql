-- Corrige 20261208210000: o RLS de insert exige developer_id vazio e é checado depois dos
-- gatilhos BEFORE, então a compra seria recusada. O vínculo passa a ser feito AFTER INSERT.
drop trigger if exists assign_template_developer on public.projects;

create or replace function public.assign_template_developer()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_template uuid;
  v_dev uuid;
begin
  if new.developer_id is not null or new.description is null then return null; end if;
  v_template := (substring(new.description from 'Origem: marketplace_template:([0-9a-fA-F-]{36})\.'))::uuid;
  if v_template is null then return null; end if;
  select dev_id into v_dev from public.marketplace_templates where id = v_template;
  if v_dev is not null and v_dev is distinct from new.client_id then
    update public.projects set developer_id = v_dev where id = new.id and developer_id is null;
  end if;
  return null;
exception when invalid_text_representation then
  return null;
end $$;
revoke all on function public.assign_template_developer() from public;

create trigger assign_template_developer after insert on public.projects
for each row execute function public.assign_template_developer();
