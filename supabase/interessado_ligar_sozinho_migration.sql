-- 30/12/2026: o nome do interessado liga sozinho ao cadastro, e a hora aparece mesmo com o nome só digitado.
-- Vale para "Parte interessada" (outro) e para terceiro marcado "(interessado)". Terceiro comum fica de fora:
-- muitos clientes aparecem como terceiro em processo de outro, e a hora não pode mudar de relatório.
create or replace function public.nome_chave(t text) returns text
language sql immutable set search_path = public as $$
  select btrim(regexp_replace(regexp_replace(sem_acento(t), '\([^)]*\)', '', 'g'), '[^a-z0-9]+', ' ', 'g'))
$$;

create or replace function public.parte_ligar_cadastro() returns trigger
language plpgsql set search_path = public as $$
declare achado uuid; quantos int; doc text;
begin
  -- Trocou o nome: a ligação antiga era de outra pessoa.
  if tg_op = 'UPDATE' then
    if new.pessoa_id is not distinct from old.pessoa_id and nome_chave(new.pessoa_nome) <> nome_chave(old.pessoa_nome) then
      new.pessoa_id := null;
    end if;
  end if;
  if new.pessoa_id is null and nome_chave(new.pessoa_nome) <> ''
     and (new.tipo_parte = 'outro' or (new.tipo_parte = 'terceiro' and sem_acento(new.pessoa_nome) like '%interessad%')) then
    doc := regexp_replace(coalesce(new.documento, ''), '\D', '', 'g');
    select count(*), (array_agg(p.id))[1] into quantos, achado from pessoas p
     where nome_chave(p.nome) = nome_chave(new.pessoa_nome)
       and (doc = '' or regexp_replace(coalesce(p.cpf_cnpj, ''), '\D', '', 'g') in ('', doc));
    -- Dois cadastros iguais: não adivinha. Pessoa já ligada ao processo: o banco não aceita repetir.
    if quantos = 1 and not exists (select 1 from partes_processo x where x.processo_id = new.processo_id and x.pessoa_id = achado and x.id <> new.id) then
      new.pessoa_id := achado;
    end if;
  end if;
  return new;
end $$;

drop trigger if exists partes_processo_ligar_cadastro on public.partes_processo;
create trigger partes_processo_ligar_cadastro
  before insert or update of pessoa_nome, pessoa_id, tipo_parte, documento on public.partes_processo
  for each row execute function public.parte_ligar_cadastro();

create or replace function public.horas_do_interessado(p_cliente uuid)
returns setof public.agenda_time_entries
language sql stable security invoker set search_path = public as $$
  with cli as (
    select nome_chave(nome) as chave, regexp_replace(coalesce(cpf_cnpj, ''), '\D', '', 'g') as doc
    from clientes where id = p_cliente
  ), pess as (
    -- Quando os dois têm CPF/CNPJ, só o documento decide (homônimo não mistura). Sem documento, vale o nome.
    select p.id from pessoas p cross join cli c
    where case when c.doc <> '' and regexp_replace(coalesce(p.cpf_cnpj, ''), '\D', '', 'g') <> ''
               then c.doc = regexp_replace(p.cpf_cnpj, '\D', '', 'g')
               else nome_chave(p.nome) = c.chave end
  ), proc as (
    select processo_id from partes_processo
    where pessoa_id in (select id from pess) and tipo_parte in ('outro', 'terceiro')
    union
    -- Nome só digitado, igual ao do cliente.
    select pp.processo_id from partes_processo pp cross join cli c
    where pp.pessoa_id is null and c.chave <> '' and nome_chave(pp.pessoa_nome) = c.chave
      and (pp.tipo_parte = 'outro' or (pp.tipo_parte = 'terceiro' and sem_acento(pp.pessoa_nome) like '%interessad%'))
      and (c.doc = '' or regexp_replace(coalesce(pp.documento, ''), '\D', '', 'g') in ('', c.doc))
  )
  select t.* from agenda_time_entries t
  left join agenda_items a on a.id = t.agenda_item_id
  where coalesce(t.processo_id, a.processo_id) in (select processo_id from proc)
    and t.cliente_id is distinct from p_cliente
$$;
