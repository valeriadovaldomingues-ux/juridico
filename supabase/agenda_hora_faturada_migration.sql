-- 22/12/2026: hora já faturada só o sócio altera ou exclui (por qualquer caminho com usuário identificado,
-- inclusive a exclusão em cascata pela Agenda). O servidor (sem auth.uid) confere a permissão no código.
create or replace function public.agenda_proteger_hora_faturada() returns trigger
language plpgsql set search_path = public as $$
begin
  if old.status_cobranca = 'faturado' and auth.uid() is not null and public.current_user_role() is distinct from 'socio' then
    raise exception 'Esta hora já foi faturada: só o sócio pode alterar ou excluir.' using errcode = '42501';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;

create or replace trigger agenda_time_entries_faturada before update or delete on public.agenda_time_entries
  for each row execute function public.agenda_proteger_hora_faturada();
