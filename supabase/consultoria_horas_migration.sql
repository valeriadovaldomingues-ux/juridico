-- Horas dentro da consultoria (10/12/2026). Só acrescenta; nenhuma hora existente é alterada.
-- A hora lançada na consultoria vai para a mesma tabela das Horas (por isso entra no relatório e no portal do cliente),
-- mas sem item na Agenda: agenda_item_id passa a ser opcional e a hora aponta para a consultoria.
-- Toda hora continua tendo uma origem: ou o item da Agenda, ou a consultoria (check abaixo).
-- on delete restrict: a consultoria com horas não pode ser apagada por engano (use "Arquivar").

alter table public.agenda_time_entries alter column agenda_item_id drop not null;

alter table public.agenda_time_entries
  add column if not exists consultoria_id uuid references public.consultorias(id) on delete restrict;

create index if not exists agenda_time_entries_consultoria
  on public.agenda_time_entries (consultoria_id) where consultoria_id is not null;

alter table public.agenda_time_entries drop constraint if exists agenda_time_entries_origem_ck;
alter table public.agenda_time_entries
  add constraint agenda_time_entries_origem_ck check (agenda_item_id is not null or consultoria_id is not null);

-- Desfazer (só se nenhuma hora foi lançada em consultoria):
--   alter table public.agenda_time_entries drop constraint agenda_time_entries_origem_ck;
--   drop index if exists public.agenda_time_entries_consultoria;
--   alter table public.agenda_time_entries drop column consultoria_id;
--   alter table public.agenda_time_entries alter column agenda_item_id set not null;
