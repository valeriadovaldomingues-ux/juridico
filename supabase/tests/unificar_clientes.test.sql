-- Testes da unificação de clientes. Rodar num banco DESCARTÁVEL (estrutura copiada, dados inventados):
-- psql -v ON_ERROR_STOP=1 -f este_arquivo. Tudo roda numa transação e é desfeito no final.
begin;

create or replace function pg_temp.falha(comando text, trecho text) returns void language plpgsql as $$
begin
  execute comando;
  raise exception 'ESPERAVA ERRO "%" e passou: %', trecho, comando;
exception when others then
  if sqlerrm like 'ESPERAVA ERRO%' then raise; end if;
  if position(trecho in sqlerrm) = 0 then raise exception 'erro diferente do esperado (%): %', trecho, sqlerrm; end if;
end $$;
create or replace function pg_temp.igual(obtido text, esperado text, o_que text) returns void language plpgsql as $$
begin
  if obtido is distinct from esperado then raise exception '%: esperado "%", veio "%"', o_que, esperado, obtido; end if;
end $$;

insert into profiles(id, nome, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'Sócia', 'socio'),
  ('00000000-0000-0000-0000-0000000000a2', 'Advogado', 'advogado'),
  ('00000000-0000-0000-0000-0000000000a3', 'Comercial', 'comercial'),
  ('00000000-0000-0000-0000-0000000000a4', 'Gerente', 'gerente'),
  ('00000000-0000-0000-0000-0000000000a5', 'Estágio', 'estagiario');

-- F fica (com CNPJ), S sai (sem documento). Como no caso real: quem tem os processos é o que sai.
insert into clientes(id, nome, cpf_cnpj, tipo_pessoa, email, telefone, cidade) values
  ('00000000-0000-0000-0000-00000000000f', 'EMPRESA TESTE LTDA', '11.222.333/0001-81', 'juridica', 'novo@teste.com', null, 'Betim'),
  ('00000000-0000-0000-0000-000000000005', 'Empresa Teste Ltda.', null, 'juridica', 'velho@teste.com', '3133330000', 'betim ');

insert into processos(id, titulo, area_direito, cliente_id) values
  ('00000000-0000-0000-0000-0000000000b1', 'p1', 'trabalhista', '00000000-0000-0000-0000-000000000005'),
  ('00000000-0000-0000-0000-0000000000b2', 'p2', 'civil', '00000000-0000-0000-0000-000000000005');
insert into consultorias(titulo, cliente_id) values ('c1', '00000000-0000-0000-0000-00000000000f');
alter table agenda_items disable trigger user;
insert into agenda_items(id, titulo, tipo, data_inicio, processo_id, cliente_id, responsavel) values
  ('00000000-0000-0000-0000-0000000000c1', 'audiência antiga', 'audiencia', '2026-03-01', '00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-000000000005', 'Marcelo Mariano');
alter table agenda_items enable trigger user;
alter table agenda_time_entries disable trigger user;
-- hora faturada com valor histórico que NÃO bate com minutos x valor/hora
insert into agenda_time_entries(id, agenda_item_id, cliente_id, inicio_em, criado_por, duracao_manual_minutos, usa_duracao_manual, cobravel, valor_hora, valor_total, status_cobranca, updated_at)
values ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-000000000005',
        '2026-03-01 10:00+00', '00000000-0000-0000-0000-0000000000a2', 60, true, true, 500, 123.45, 'faturado', '2026-03-02 00:00+00');
alter table agenda_time_entries enable trigger user;
-- cobrança paga antiga, sem receita lançada: mudar de cliente não pode criar receita
alter table cobrancas disable trigger user;
insert into cobrancas(id, cliente_id, valor, data_vencimento, descricao, status)
values ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-000000000005', 100, '2026-01-10', 'boleto antigo', 'paga');
alter table cobrancas enable trigger user;
insert into portal_acessos(cliente_id, ativo) values ('00000000-0000-0000-0000-000000000005', false);
insert into cliente_contatos(id, cliente_id, nome, criado_por, contato_principal) values
  ('00000000-0000-0000-0000-000000000c01', '00000000-0000-0000-0000-000000000005', 'contato S', '00000000-0000-0000-0000-0000000000a1', true),
  ('00000000-0000-0000-0000-000000000c02', '00000000-0000-0000-0000-00000000000f', 'contato F', '00000000-0000-0000-0000-0000000000a1', true);

create temp table ids as select '00000000-0000-0000-0000-00000000000f'::uuid f, '00000000-0000-0000-0000-000000000005'::uuid s,
  '00000000-0000-0000-0000-0000000000a1'::uuid socia, '00000000-0000-0000-0000-0000000000a2'::uuid adv;

-- 1. Prévia
do $$
declare p jsonb; i record;
begin
  select * into i from ids;
  p := unificacao_prever(i.f, i.s);
  perform pg_temp.igual(p->>'grupo', 'A', 'grupo');
  perform pg_temp.igual(p->'transferir'->>'processos', '2', 'processos a transferir');
  perform pg_temp.igual(p->'ja_tem'->>'consultorias', '1', 'o que o cadastro que fica já tem');
  perform pg_temp.igual(p->'transferir'->>'agenda_time_entries', '1', 'horas a transferir');
  perform pg_temp.igual(p->'preencher'->>'telefone', '3133330000', 'preencher telefone');
  perform pg_temp.igual((p->'preencher' ? 'email')::text, 'false', 'email não é preenchido (divergente)');
  perform pg_temp.igual((select string_agg(d->>'campo', ',' order by d->>'campo') from jsonb_array_elements(p->'divergencias') d), 'email', 'divergências (cidade igual não conta)');
  perform pg_temp.igual(p->'horas_faturadas'->>'quantidade', '1', 'aviso de hora faturada');
  perform pg_temp.igual(jsonb_array_length(p->'bloqueios')::text, '0', 'sem bloqueios: ' || (p->'bloqueios')::text);
  perform pg_temp.igual((length(p->>'codigo') > 0)::text, 'true', 'código de conferência');
  -- ordem invertida no grupo A
  p := unificacao_prever(i.s, i.f);
  perform pg_temp.igual((p->'bloqueios'->>0 like '%troque a ordem%')::text, 'true', 'ordem invertida bloqueia');
end $$;

-- 2. Grupos C e D e conflitos
do $$
declare x uuid; y uuid; p jsonb; i record;
begin
  select * into i from ids;
  insert into clientes(nome) values ('Sem Doc') returning id into x;
  insert into clientes(nome) values ('Sem Doc') returning id into y;
  p := unificacao_prever(x, y);
  perform pg_temp.igual(p->>'grupo', 'C', 'grupo C');
  perform pg_temp.igual((jsonb_array_length(p->'bloqueios') > 0)::text, 'true', 'C bloqueia');
  update clientes set cpf_cnpj = '19.069.607/0001-56' where id = x;
  update clientes set cpf_cnpj = '19.069.607/0013-90' where id = y;
  p := unificacao_prever(x, y);
  perform pg_temp.igual(p->>'grupo', 'D', 'grupo D (matriz e filial)');
  perform pg_temp.igual((jsonb_array_length(p->'bloqueios') > 0)::text, 'true', 'D bloqueia');
  update clientes set cpf_cnpj = '19069607000156' where id = y;
  p := unificacao_prever(x, y);
  perform pg_temp.igual(p->>'grupo', 'B', 'mesmo documento, com e sem máscara');
  insert into honorarios_contratos(cliente_id, valor_mensal, status) values (x, 10, 'ativo'), (y, 20, 'ativo');
  insert into grade_pagamento_clientes(cliente_id) values (x), (y);
  p := unificacao_prever(x, y);
  perform pg_temp.igual(jsonb_array_length(p->'bloqueios')::text, '2', 'contrato ativo e grade nos dois');
  perform pg_temp.falha(format('select unificar_clientes(%L,%L,''{}'',%L,%L)', x, y, i.socia, p->>'codigo'), 'contrato');
end $$;

-- 3. Recusas
do $$
declare p jsonb; i record;
begin
  select * into i from ids;
  p := unificacao_prever(i.f, i.s);
  perform pg_temp.falha(format('select unificar_clientes(%L,%L,''{"email":"fica"}'',%L,%L)', i.f, i.s, '00000000-0000-0000-0000-0000000000a3', p->>'codigo'), 'sócio');
  perform pg_temp.falha(format('select unificar_clientes(%L,%L,''{}'',%L,%L)', i.f, i.s, i.socia, p->>'codigo'), 'email');
  perform pg_temp.falha(format('select unificar_clientes(%L,%L,''{"email":"fica"}'',%L,''errado'')', i.f, i.s, i.socia), 'mudaram');
  perform pg_temp.falha(format('select unificar_clientes(%L,%L,''{"email":"fica"}'',%L,%L)', i.f, i.f, i.socia, p->>'codigo'), 'mesmo cadastro');
end $$;

-- 4. Atomicidade: se qualquer parte falha, nada muda
create function pg_temp.explode() returns trigger language plpgsql as $$ begin raise exception 'falha simulada'; end $$;
create trigger explode before update on portal_acessos for each row execute function pg_temp.explode();
do $$
declare p jsonb; i record;
begin
  select * into i from ids;
  p := unificacao_prever(i.f, i.s);
  perform pg_temp.falha(format('select unificar_clientes(%L,%L,''{"email":"sai"}'',%L,%L)', i.f, i.s, i.socia, p->>'codigo'), 'falha simulada');
  perform pg_temp.igual((select count(*) from processos where cliente_id = i.s)::text, '2', 'processos continuam no antigo');
  perform pg_temp.igual((select email from clientes where id = i.f), 'novo@teste.com', 'email não mudou');
  perform pg_temp.igual((select count(*) from clientes_unificacoes)::text, '0', 'sem registro');
end $$;
drop trigger explode on portal_acessos;

-- 5. Unificação
create temp table foto as select
  (select to_jsonb(t) - 'cliente_id' from agenda_time_entries t where id = '00000000-0000-0000-0000-0000000000d1') hora,
  (select to_jsonb(a) - 'cliente_id' - 'updated_at' from agenda_items a where id = '00000000-0000-0000-0000-0000000000c1') compromisso,
  (select count(*) from financeiro_lancamentos) lancamentos,
  (select to_jsonb(c) from clientes c, ids where c.id = ids.f) fica,
  (select to_jsonb(c) from clientes c, ids where c.id = ids.s) sai;
create temp table feito(id uuid);
do $$
declare p jsonb; i record; u uuid; c clientes;
begin
  select * into i from ids;
  p := unificacao_prever(i.f, i.s);
  u := unificar_clientes(i.f, i.s, '{"email":"sai"}', i.socia, p->>'codigo');
  insert into feito values (u);
  perform pg_temp.igual((select count(*) from processos where cliente_id = i.f)::text, '2', 'processos transferidos');
  perform pg_temp.igual((select count(*) from consultorias where cliente_id = i.f)::text, '1', 'consultorias');
  perform pg_temp.igual((select count(*) from cobrancas where cliente_id = i.f)::text, '1', 'cobrança');
  perform pg_temp.igual((select count(*) from portal_acessos where cliente_id = i.f)::text, '1', 'portal');
  perform pg_temp.igual((select count(*) from cliente_contatos where cliente_id = i.f)::text, '2', 'contatos');
  perform pg_temp.igual((select count(*) from cliente_contatos where cliente_id = i.f and contato_principal)::text, '1', 'um só principal');
  perform pg_temp.igual((select (to_jsonb(t) - 'cliente_id')::text from agenda_time_entries t where id = '00000000-0000-0000-0000-0000000000d1'), (select hora::text from foto), 'hora faturada intacta (valor, datas, situação)');
  perform pg_temp.igual((select cliente_id::text from agenda_time_entries where id = '00000000-0000-0000-0000-0000000000d1'), i.f::text, 'hora foi para o que fica');
  perform pg_temp.igual((select (to_jsonb(a) - 'cliente_id' - 'updated_at')::text from agenda_items a where id = '00000000-0000-0000-0000-0000000000c1'), (select compromisso::text from foto), 'audiência sem responsável novo');
  perform pg_temp.igual((select count(*) from financeiro_lancamentos)::text, (select lancamentos::text from foto), 'nenhuma receita criada');
  select * into c from clientes where id = i.f;
  perform pg_temp.igual(c.telefone, '3133330000', 'telefone completado');
  perform pg_temp.igual(c.email, 'velho@teste.com', 'divergência: escolhi o do que sai');
  perform pg_temp.igual(c.cpf_cnpj, '11.222.333/0001-81', 'documento mantido');
  select * into c from clientes where id = i.s;
  perform pg_temp.igual((c.arquivado_em is not null)::text, 'true', 'arquivado, não apagado');
  perform pg_temp.igual(c.substituido_por::text, i.f::text, 'indica o substituto');
  perform pg_temp.igual(c.ativo::text, 'false', 'inativo');
  perform pg_temp.igual((select feito_por::text from clientes_unificacoes where id = u), i.socia::text, 'quem fez');
  perform pg_temp.igual((select jsonb_array_length(movidos->'processos.cliente_id')::text from clientes_unificacoes where id = u), '2', 'o que foi transferido');
  perform pg_temp.igual((select count(*) from clientes_ids_busca('empresa teste', 20, null, true))::text, '1', 'arquivado fora da busca');
  perform pg_temp.falha(format('select unificar_clientes(%L,%L,''{}'',%L,''x'')', i.f, i.s, i.socia), 'arquivado');
end $$;

-- 6. Fora da unificação, as regras automáticas continuam valendo
do $$
begin
  update agenda_time_entries set duracao_manual_minutos = 120 where id = '00000000-0000-0000-0000-0000000000d1';
  perform pg_temp.igual((select valor_total::text from agenda_time_entries where id = '00000000-0000-0000-0000-0000000000d1'), '1000.00', 'recalcula normalmente');
  update agenda_time_entries set duracao_manual_minutos = 60 where id = '00000000-0000-0000-0000-0000000000d1';
end $$;

-- 7. Desfazer
do $$
declare i record; u uuid; r jsonb; c clientes;
begin
  select * into i from ids;
  select id into u from feito;
  perform pg_temp.falha(format('select desfazer_unificacao(%L,%L)', u, '00000000-0000-0000-0000-0000000000a3'), 'sócio');
  update clientes set telefone = '3199999999' where id = i.f;  -- alterado depois: não pode ser perdido
  r := desfazer_unificacao(u, i.socia);
  perform pg_temp.igual((select count(*) from processos where cliente_id = i.s)::text, '2', 'processos voltaram');
  perform pg_temp.igual((select count(*) from consultorias where cliente_id = i.f)::text, '1', 'o que já era do que fica, fica');
  perform pg_temp.igual((select count(*) from cliente_contatos where cliente_id = i.s and contato_principal)::text, '1', 'principal restaurado');
  select * into c from clientes where id = i.f;
  perform pg_temp.igual(c.email, 'novo@teste.com', 'email restaurado');
  perform pg_temp.igual(c.telefone, '3199999999', 'mudança posterior preservada');
  perform pg_temp.igual(r->'campos_mantidos'->>0, 'telefone', 'e avisada');
  select * into c from clientes where id = i.s;
  perform pg_temp.igual((c.arquivado_em is null and c.substituido_por is null and c.ativo)::text, 'true', 'antigo reativado');
  perform pg_temp.falha(format('select desfazer_unificacao(%L,%L)', u, i.socia), 'já foi desfeita');
end $$;

-- 8. Só o servidor executa
do $$
begin
  perform pg_temp.igual((select bool_or(has_function_privilege(r, p.oid, 'execute'))::text from pg_proc p, unnest(array['anon','authenticated']) r
    where p.proname in ('unificacao_prever','unificar_clientes','desfazer_unificacao')), 'false', 'sem acesso direto');
  perform pg_temp.igual((has_table_privilege('authenticated', 'clientes_unificacoes', 'select'))::text, 'false', 'registro protegido');
end $$;

-- 9. Ligações de "dono" entre cadastros, datas e etiquetas
do $$
declare x uuid; y uuid; holding uuid; ligada uuid; u uuid; p jsonb; i record; c clientes;
begin
  select * into i from ids;
  insert into clientes(nome, cpf_cnpj) values ('Holding', '33.333.333/0001-33') returning id into holding;
  insert into clientes(nome, cpf_cnpj, data_nascimento, tags, dono_id) values ('Dona Ana', '123.456.789-09', '1990-05-04', array['vip'], holding) returning id into y;
  insert into clientes(nome, cpf_cnpj, dono_id) values ('Dona Ana', '12345678909', y) returning id into x;  -- o que fica apontava para o que sai
  insert into clientes(nome, dono_id) values ('Empresa da Ana', y) returning id into ligada;
  p := unificacao_prever(x, y);
  perform pg_temp.igual(jsonb_array_length(p->'divergencias')::text, '0', 'não pergunta se o dono é o cadastro que sai: ' || (p->'divergencias')::text);
  u := unificar_clientes(x, y, '{}', i.socia, p->>'codigo');
  select * into c from clientes where id = x;
  perform pg_temp.igual(c.dono_id::text, holding::text, 'herda o dono');
  perform pg_temp.igual(c.data_nascimento::text, '1990-05-04', 'data completada');
  perform pg_temp.igual(c.tags::text, '{vip}', 'etiquetas completadas');
  perform pg_temp.igual((select dono_id::text from clientes where id = ligada), x::text, 'empresa passa a apontar para o que fica');
  perform desfazer_unificacao(u, i.socia);
  select * into c from clientes where id = x;
  perform pg_temp.igual(c.dono_id::text, y::text, 'dono original restaurado');
  perform pg_temp.igual(coalesce(c.data_nascimento::text, 'vazio'), 'vazio', 'data volta a vazia');
  perform pg_temp.igual((select dono_id::text from clientes where id = ligada), y::text, 'empresa volta');
end $$;

-- 10. Portal: quem estava conectado precisa entrar de novo (ao unificar e ao desfazer)
do $$
declare x uuid; y uuid; u uuid; p jsonb; i record;
begin
  select * into i from ids;
  insert into clientes(nome, cpf_cnpj) values ('Portal Ltda', '44.444.444/0001-44') returning id into x;
  insert into clientes(nome) values ('Portal Ltda') returning id into y;
  insert into portal_sessoes(token_hash, cliente_id, expira_em) values ('t1', x, now() + interval '1 day'), ('t2', y, now() + interval '1 day');
  insert into portal_codigos(cliente_id, codigo_hash, expira_em) values (y, 'h1', now() + interval '1 hour');
  p := unificacao_prever(x, y);
  u := unificar_clientes(x, y, '{}', i.socia, p->>'codigo');
  perform pg_temp.igual((select count(*)::text from portal_sessoes where cliente_id in (x, y) and revogada_em is null), '0', 'sessões encerradas ao unificar');
  perform pg_temp.igual((select count(*)::text from portal_codigos where cliente_id in (x, y) and usado_em is null and invalidado_em is null), '0', 'códigos anulados');
  insert into portal_sessoes(token_hash, cliente_id, expira_em) values ('t3', x, now() + interval '1 day');
  perform desfazer_unificacao(u, i.socia);
  perform pg_temp.igual((select count(*)::text from portal_sessoes where cliente_id in (x, y) and revogada_em is null), '0', 'sessões encerradas ao desfazer');
end $$;

-- 11. Arquivar só pela unificação: a equipe não consegue mexer nessas colunas direto
alter table clientes disable row level security;
grant select, insert, update on clientes to authenticated;
set local role authenticated;
select pg_temp.falha($c$update clientes set arquivado_em = now() where nome = 'Portal Ltda'$c$, 'só pela unificação');
select pg_temp.falha($c$update clientes set substituido_por = '00000000-0000-0000-0000-00000000000f' where nome = 'Portal Ltda'$c$, 'só pela unificação');
select pg_temp.falha($c$insert into clientes(nome, arquivado_em) values ('x', now())$c$, 'só pela unificação');
update clientes set cidade = 'Betim' where nome = 'Portal Ltda';
reset role;

-- 12. Advogado também unifica e desfaz; com acesso ativo ao portal do cliente, só sócio
do $$
declare x uuid; y uuid; u uuid; p jsonb; i record;
begin
  select * into i from ids;
  insert into clientes(nome, cpf_cnpj) values ('Sem Portal', '55.555.555/0001-55') returning id into x;
  insert into clientes(nome) values ('Sem Portal') returning id into y;
  p := unificacao_prever(x, y);
  u := unificar_clientes(x, y, '{}', i.adv, p->>'codigo');
  perform desfazer_unificacao(u, i.adv);
  perform pg_temp.igual((select count(*)::text from clientes where id = y and arquivado_em is null), '1', 'advogado unifica e desfaz');

  p := unificacao_prever(x, y);
  u := unificar_clientes(x, y, '{}', '00000000-0000-0000-0000-0000000000a4', p->>'codigo');
  perform desfazer_unificacao(u, '00000000-0000-0000-0000-0000000000a4');
  p := unificacao_prever(x, y);
  u := unificar_clientes(x, y, '{}', '00000000-0000-0000-0000-0000000000a5', p->>'codigo');
  perform desfazer_unificacao(u, '00000000-0000-0000-0000-0000000000a5');

  insert into clientes(nome, cpf_cnpj) values ('Com Portal', '66.666.666/0001-66') returning id into x;
  insert into clientes(nome) values ('Com Portal') returning id into y;
  insert into portal_acessos(cliente_id, email_acesso, ativo) values (y, 'portal@teste.com', true);
  p := unificacao_prever(x, y);
  perform pg_temp.falha(format('select unificar_clientes(%L,%L,''{}'',%L,%L)', x, y, i.adv, p->>'codigo'), 'portal');
  u := unificar_clientes(x, y, '{}', i.socia, p->>'codigo');
  perform pg_temp.falha(format('select desfazer_unificacao(%L,%L)', u, i.adv), 'portal');
  perform desfazer_unificacao(u, i.socia);
end $$;

select 'TODOS OS TESTES PASSARAM' as resultado;
rollback;
