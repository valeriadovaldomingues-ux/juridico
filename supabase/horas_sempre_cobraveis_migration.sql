-- 30/12/2026 (pedido da Valéria): toda hora NOVA entra como cobrada, por qualquer meio.
-- Só no INSERT: corrigir um lançamento repetido (desmarcar na edição) continua possível.
-- O nome começa com "agenda_" para rodar antes de trg_agenda_time_entries_derived_fields.
-- Desfazer: drop trigger agenda_time_entries_000_sempre_cobravel on public.agenda_time_entries;
create or replace function public.agenda_hora_nova_cobravel()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.cobravel := true;
  if new.status_cobranca is null or new.status_cobranca = 'nao_faturavel' then
    new.status_cobranca := 'pendente';
  end if;
  return new;
end $$;

drop trigger if exists agenda_time_entries_000_sempre_cobravel on public.agenda_time_entries;
create trigger agenda_time_entries_000_sempre_cobravel
  before insert on public.agenda_time_entries
  for each row execute function public.agenda_hora_nova_cobravel();
