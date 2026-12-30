-- 30/12/2026: horas de processos em que o cliente do relatório é só "interessado".
-- A regra fica aqui, num lugar só: tela de Horas, PDF, Claude e GPT chamam esta função.
-- Liga cliente e pessoa pelo CPF/CNPJ; pelo nome (sem acento) só quando falta documento. Autor e réu não entram.
-- Não repete as horas que já são do próprio cliente.
create or replace function public.horas_do_interessado(p_cliente uuid)
returns setof public.agenda_time_entries
language sql stable security invoker set search_path = public as $$
  with pess as (
    -- Quando os dois têm CPF/CNPJ, só o documento decide (homônimo não mistura). Sem documento, vale o nome.
    select p.id from pessoas p
    join clientes c on c.id = p_cliente
    cross join lateral (select regexp_replace(coalesce(c.cpf_cnpj, ''), '\D', '', 'g') as dc,
                               regexp_replace(coalesce(p.cpf_cnpj, ''), '\D', '', 'g') as dp) d
    where case when d.dc <> '' and d.dp <> '' then d.dc = d.dp
               else sem_acento(p.nome) = sem_acento(c.nome) end
  ), proc as (
    select processo_id from partes_processo
    where pessoa_id in (select id from pess) and tipo_parte in ('outro', 'terceiro')
  )
  select t.* from agenda_time_entries t
  left join agenda_items a on a.id = t.agenda_item_id
  where coalesce(t.processo_id, a.processo_id) in (select processo_id from proc)
    and t.cliente_id is distinct from p_cliente
$$;

revoke all on function public.horas_do_interessado(uuid) from public, anon;
grant execute on function public.horas_do_interessado(uuid) to authenticated, service_role;
