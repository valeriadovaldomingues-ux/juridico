-- 22/12/2026: a cópia também vale para hora apagada sozinha; hora de consultoria não tem tarefa na Agenda.
alter table public.agenda_exclusoes_log alter column agenda_item_id drop not null;
