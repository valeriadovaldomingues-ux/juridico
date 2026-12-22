-- 22/12/2026 (pedido da Tuane e da Valéria): toda a equipe pode excluir item da agenda lançado errado.
-- Como a exclusão leva junto as horas do item (ON DELETE CASCADE), o banco guarda antes uma cópia de tudo,
-- com quem apagou e quando, para dar para recuperar.
create table if not exists public.agenda_exclusoes_log (
  id             uuid primary key default gen_random_uuid(),
  agenda_item_id uuid not null,
  item           jsonb not null,
  horas          jsonb not null default '[]'::jsonb,
  excluido_por   uuid,
  excluido_em    timestamptz not null default now()
);
alter table public.agenda_exclusoes_log enable row level security; -- sem políticas: só o serviço (servidor) lê
revoke all on public.agenda_exclusoes_log from anon, authenticated;

-- BEFORE DELETE: roda antes da cascata, então as horas ainda existem.
create or replace function public.agenda_registrar_exclusao_completa() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.agenda_exclusoes_log (agenda_item_id, item, horas, excluido_por)
  values (
    old.id,
    to_jsonb(old),
    coalesce((select jsonb_agg(to_jsonb(h)) from public.agenda_time_entries h where h.agenda_item_id = old.id), '[]'::jsonb),
    auth.uid()
  );
  return old;
end $$;
revoke execute on function public.agenda_registrar_exclusao_completa() from public, anon, authenticated;

drop trigger if exists agenda_items_log_exclusao on public.agenda_items;
create trigger agenda_items_log_exclusao before delete on public.agenda_items
  for each row execute function public.agenda_registrar_exclusao_completa();
