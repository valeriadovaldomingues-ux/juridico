-- 22/12/2026 (Valéria): a pré-depuração passa a gravar no Kanban. A rotina só chama esta função: ela não
-- consegue mover, concluir, arquivar, trocar responsável nem criar prazo. Qualquer pessoa troca o
-- responsável do cartão, e a hora da leitura acompanha quem assumir.
create or replace function public.registrar_pre_depuracao(
  p_cartao uuid, p_bloco text, p_responsavel uuid, p_minutos int,
  p_andamento_titulo text default null, p_andamento_data date default null
) returns text language plpgsql set search_path = public as $f$
declare
  c kanban_tasks; proc processos; pessoa uuid; nome_pessoa text; andamento uuid; item uuid; achados int;
  marca text := '[pré-depuração cartão:' || p_cartao || ']';
begin
  select * into c from kanban_tasks where id = p_cartao for update;
  if not found or c.arquivado or c.trello_list_nome is null or c.trello_list_nome not in
     ('PLANILHA DIÁRIA', 'Pesquisa automática DJEN (Planilha diária)', 'PLANILHA SEMANAL') then
    raise exception 'cartão fora das colunas de entrada';
  end if;
  if coalesce(p_bloco, '') not like 'PRÉ-DEPURAÇÃO — %' then raise exception 'bloco inválido'; end if;
  if p_minutos is null or p_minutos < 1 or p_minutos > 60 then raise exception 'minutos inválidos'; end if;
  if not exists (select 1 from profiles where id = p_responsavel and ativo) then raise exception 'responsável inválido'; end if;
  if position('PRÉ-DEPURAÇÃO — ' in coalesce(c.descricao, '')) > 0 then return 'já tinha'; end if;

  update kanban_tasks set updated_at = now(), descricao = case when btrim(coalesce(c.descricao, '')) = '' then p_bloco
    else regexp_replace(c.descricao, '\s+$', '') || E'\n\n' || p_bloco end where id = c.id;
  insert into kanban_historico(task_id, acao) values (c.id, 'edicao');

  if btrim(coalesce(p_andamento_titulo, '')) = '' or p_andamento_data is null then return 'só no cartão'; end if;

  if c.processo_id is not null then
    select * into proc from processos where id = c.processo_id;
  elsif length(regexp_replace(coalesce(c.numero_processo, ''), '\D', '', 'g')) = 20 then
    select count(*) into achados from processos
      where regexp_replace(numero_processo, '\D', '', 'g') = regexp_replace(c.numero_processo, '\D', '', 'g');
    if achados = 1 then
      select * into proc from processos
        where regexp_replace(numero_processo, '\D', '', 'g') = regexp_replace(c.numero_processo, '\D', '', 'g');
    end if;
  end if;
  if proc.id is null or proc.status = 'substabelecido' then return 'só no cartão'; end if;
  if exists (select 1 from processo_andamentos where processo_id = proc.id and titulo = p_andamento_titulo
             and data_andamento::date = p_andamento_data) then return 'só no cartão (andamento já existia)'; end if;

  pessoa := coalesce(c.responsavel_id, p_responsavel);
  select nome into nome_pessoa from profiles where id = pessoa;
  insert into processo_andamentos(processo_id, data_andamento, tipo, titulo, origem, responsavel_id, criado_por)
    values (proc.id, p_andamento_data + time '12:00', 'publicacao', p_andamento_titulo, 'publicacao', pessoa, pessoa)
    returning id into andamento;
  insert into agenda_items(titulo, descricao, tipo, status, data_inicio, processo_id, cliente_id, responsavel, andamento_id)
    values (p_andamento_titulo, marca, 'tarefa', 'concluido', (now() at time zone 'America/Sao_Paulo')::date,
            proc.id, proc.cliente_id, nome_pessoa, andamento)
    returning id into item;
  insert into agenda_time_entries(agenda_item_id, processo_id, cliente_id, inicio_em, duracao_manual_minutos,
                                  usa_duracao_manual, criado_por, descricao_atividade)
    values (item, proc.id, proc.cliente_id, now(), p_minutos, true, pessoa, 'Leitura de publicação: ' || p_andamento_titulo);
  return 'cartão, andamento e horas';
end $f$;
revoke execute on function public.registrar_pre_depuracao(uuid, text, uuid, int, text, date) from public, anon, authenticated;

-- A hora da leitura acompanha o responsável do cartão (menos a já faturada).
create or replace function public.kanban_hora_da_leitura_segue_responsavel() returns trigger
language plpgsql security definer set search_path = public as $f$
declare marca text := '%[pré-depuração cartão:' || new.id || ']%';
begin
  if new.responsavel_id is not null and new.responsavel_id is distinct from old.responsavel_id then
    update agenda_time_entries e set criado_por = new.responsavel_id from agenda_items i
      where e.agenda_item_id = i.id and i.descricao like marca and e.status_cobranca <> 'faturado';
    update agenda_items set responsavel = (select nome from profiles where id = new.responsavel_id)
      where descricao like marca;
  end if;
  return new;
end $f$;
create or replace trigger kanban_hora_da_leitura after update of responsavel_id on public.kanban_tasks
  for each row execute function public.kanban_hora_da_leitura_segue_responsavel();
