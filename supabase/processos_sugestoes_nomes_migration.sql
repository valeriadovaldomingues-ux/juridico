-- Busca de processos: sugestões de nomes enquanto se digita (cliente, parte contrária, envolvido)
-- e lista dos processos de um nome escolhido. Só leitura; SECURITY INVOKER (a RLS continua valendo).
-- Usa public.sem_acento (processos_busca_geral_migration.sql).

-- Mesmo nome escrito com ou sem acento e pontuação ("LTDA." e "LTDA") conta como um só.
create or replace function public.chave_nome(t text)
returns text language sql immutable parallel safe
set search_path = public
as $$
  select btrim(regexp_replace(public.sem_acento(t), '[^a-z0-9]+', ' ', 'g'))
$$;

create or replace function public.processos_sugestoes_nomes(q text, lim int default 10)
returns table (nome text, papeis text[], processos int)
language sql stable security invoker
set search_path = public
as $$
  with t as (select public.chave_nome(q) as txt),
  todos as (
    select c.nome, 'cliente'::text as papel, p.id as pid
    from processos p join clientes c on c.id = p.cliente_id
    union all
    select pp.pessoa_nome, case when pp.tipo_parte = 'outro' then 'envolvido' else 'contraria' end, pp.processo_id
    from partes_processo pp
    join processos p on p.id = pp.processo_id
    left join clientes c on c.id = p.cliente_id
    -- O próprio cliente lançado também como parte não vira "parte contrária".
    where public.chave_nome(pp.pessoa_nome) is distinct from public.chave_nome(c.nome)
       or c.id is null
  ),
  casa as (
    select k.chave, k.nome, k.papel, k.pid, ' ' || k.chave like '% ' || t.txt || '%' as no_inicio
    from (select public.chave_nome(todos.nome) as chave, todos.nome, todos.papel, todos.pid from todos) k, t
    where length(t.txt) >= 2 and strpos(k.chave, t.txt) > 0
  )
  select mode() within group (order by btrim(c.nome)), array_agg(distinct c.papel), count(distinct c.pid)::int
  from casa c
  -- Primeiro quem tem palavra COMEÇANDO com o texto; o "meio da palavra" só se não houver nenhum.
  where c.no_inicio or not exists (select 1 from casa x where x.no_inicio)
  group by c.chave
  order by (c.chave like (select txt from t) || '%') desc, count(distinct c.pid) desc, c.chave
  limit least(greatest(lim, 1), 20)
$$;

create or replace function public.processos_por_nome(p_nome text)
returns setof public.processos
language sql stable security invoker
set search_path = public
as $$
  select p.*
  from processos p
  where public.chave_nome(p_nome) <> '' and p.id in (
    select p2.id from processos p2 join clientes c on c.id = p2.cliente_id
    where public.chave_nome(c.nome) = public.chave_nome(p_nome)
    union
    select pp.processo_id from partes_processo pp
    where public.chave_nome(pp.pessoa_nome) = public.chave_nome(p_nome)
  )
$$;

revoke execute on function public.chave_nome(text) from public, anon;
revoke execute on function public.processos_sugestoes_nomes(text, int) from public, anon;
revoke execute on function public.processos_por_nome(text) from public, anon;
grant execute on function public.chave_nome(text) to authenticated, service_role;
grant execute on function public.processos_sugestoes_nomes(text, int) to authenticated, service_role;
grant execute on function public.processos_por_nome(text) to authenticated, service_role;
