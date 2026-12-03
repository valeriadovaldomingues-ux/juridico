-- 03/12/2026 — pedido da Valéria: estagiário pode lançar qualquer coisa ligada a processo.
-- Liberado aqui no banco: andamentos de QUALQUER tipo (antes só 'observacao') e ata de audiência.
-- Horas (agenda_time_entries) e prazos/compromissos (agenda_items) já permitiam o estagiário.
-- Continua só do sócio: editar e excluir andamento. Idempotente.

drop policy if exists processo_andamentos_insert_staff on public.processo_andamentos;
create policy processo_andamentos_insert_staff on public.processo_andamentos
  for insert to authenticated
  with check (public.current_user_role() in ('estagiario', 'administrativo', 'advogado', 'gerente', 'socio'));

drop policy if exists atas_audiencia_insert_staff on public.atas_audiencia;
create policy atas_audiencia_insert_staff on public.atas_audiencia
  for insert to authenticated
  with check (public.current_user_role() in ('estagiario', 'administrativo', 'advogado', 'gerente', 'socio') and criado_por = auth.uid());
