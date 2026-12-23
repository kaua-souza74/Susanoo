-- Sessões da própria conta, para Configurações mostrar outros aparelhos conectados.
create or replace function public.list_my_sessions()
returns table (id uuid, user_agent text, created_at timestamptz, last_active timestamptz, is_current boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select s.id,
         left(s.user_agent, 300),
         s.created_at,
         coalesce(s.refreshed_at::timestamptz, s.updated_at, s.created_at),
         s.id::text = (auth.jwt() ->> 'session_id')
  from auth.sessions s
  where s.user_id = auth.uid()
    and (s.not_after is null or s.not_after > now())
  order by coalesce(s.refreshed_at::timestamptz, s.updated_at, s.created_at) desc
  limit 50;
$$;

-- Desconecta outro aparelho da própria conta (apaga a sessão e os tokens de renovação dela).
create or replace function public.revoke_my_session(p_session uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_session::text = (auth.jwt() ->> 'session_id') then
    return false;
  end if;
  delete from auth.sessions where id = p_session and user_id = auth.uid();
  return found;
end;
$$;

revoke all on function public.list_my_sessions() from public, anon;
revoke all on function public.revoke_my_session(uuid) from public, anon;
grant execute on function public.list_my_sessions() to authenticated;
grant execute on function public.revoke_my_session(uuid) to authenticated;
