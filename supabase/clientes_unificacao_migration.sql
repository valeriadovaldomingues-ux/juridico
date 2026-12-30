-- Unificação de clientes duplicados (30/12/2026, pedido da Valéria).
-- Regras: sócio, advogado, gerente e estagiário (com acesso ativo ao portal, só sócio); tudo numa transação; completa apenas campos vazios (divergência = escolha);
-- não altera valores, datas nem situação de horas e cobranças; arquiva (não apaga) o que sai;
-- registra o que foi movido para permitir desfazer. Testes: supabase/tests/unificar_clientes.test.sql

alter table public.clientes add column if not exists arquivado_em timestamptz;
alter table public.clientes add column if not exists substituido_por uuid references public.clientes(id);
alter table public.clientes drop constraint if exists clientes_nao_substitui_a_si;
alter table public.clientes add constraint clientes_nao_substitui_a_si check (substituido_por is distinct from id);

-- Arquivar é só pela unificação (que roda como service_role): a equipe não altera essas colunas direto.
create or replace function public.clientes_proteger_arquivo() returns trigger
language plpgsql set search_path to 'public' as $$
declare mexeu boolean;
begin
  if tg_op = 'INSERT' then
    mexeu := new.arquivado_em is not null or new.substituido_por is not null;
  else
    mexeu := new.arquivado_em is distinct from old.arquivado_em or new.substituido_por is distinct from old.substituido_por;
  end if;
  if mexeu and current_user in ('authenticated', 'anon') then
    raise exception 'arquivar um cliente é só pela unificação' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists clientes_proteger_arquivo on public.clientes;
create trigger clientes_proteger_arquivo before insert or update on public.clientes
  for each row execute function public.clientes_proteger_arquivo();

create index if not exists clientes_substituido_por_idx on public.clientes(substituido_por) where substituido_por is not null;

create table if not exists public.clientes_unificacoes (
  id uuid primary key default gen_random_uuid(),
  feito_em timestamptz not null default now(),
  feito_por uuid not null,
  cliente_fica uuid not null references public.clientes(id),
  cliente_sai uuid not null references public.clientes(id),
  movidos jsonb not null,
  completados jsonb not null default '{}',
  fica_antes jsonb not null,
  sai_antes jsonb not null,
  contatos_desmarcados jsonb not null default '[]',
  desfeito_em timestamptz,
  desfeito_por uuid
);
alter table public.clientes_unificacoes enable row level security;
revoke all on public.clientes_unificacoes from anon, authenticated;
grant all on public.clientes_unificacoes to service_role;

-- Verdadeiro só durante a unificação e só quando a ÚNICA mudança na linha é o cliente.
create or replace function public.so_trocou_cliente(antes jsonb, depois jsonb) returns boolean
language sql stable set search_path to 'public' as $$
  select coalesce(current_setting('app.unificando', true), '') = 'on'
     and (antes - 'cliente_id' - 'updated_at') = (depois - 'cliente_id' - 'updated_at')
$$;

-- Ações automáticas já existentes, agora ignorando a simples troca de cliente feita pela unificação
CREATE OR REPLACE FUNCTION public.set_agenda_time_entries_derived_fields()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
DECLARE
  effective_minutes integer;
BEGIN
  IF TG_OP = 'UPDATE' AND public.so_trocou_cliente(to_jsonb(OLD), to_jsonb(NEW)) THEN RETURN NEW; END IF;
  NEW.updated_at = now();

  IF NEW.inicio_em IS NOT NULL AND NEW.fim_em IS NOT NULL THEN
    NEW.duracao_calculada_minutos := GREATEST(
      0,
      FLOOR(EXTRACT(EPOCH FROM (NEW.fim_em - NEW.inicio_em)) / 60)::integer
    );
  ELSE
    NEW.duracao_calculada_minutos := NULL;
  END IF;

  IF NEW.usa_duracao_manual AND NEW.duracao_manual_minutos IS NOT NULL THEN
    effective_minutes := GREATEST(0, NEW.duracao_manual_minutos);
  ELSE
    effective_minutes := NEW.duracao_calculada_minutos;
  END IF;

  IF NEW.cobravel IS NOT TRUE OR NEW.status_cobranca = 'nao_faturavel' THEN
    NEW.cobravel := false;
    NEW.status_cobranca := 'nao_faturavel';
    NEW.valor_total := NULL;
  ELSIF NEW.valor_hora IS NOT NULL AND effective_minutes IS NOT NULL THEN
    NEW.status_cobranca := COALESCE(NEW.status_cobranca, 'pendente');
    NEW.valor_total := ROUND(((effective_minutes::numeric / 60) * NEW.valor_hora)::numeric, 2);
  ELSE
    NEW.valor_total := NULL;
    IF NEW.status_cobranca IS NULL THEN
      NEW.status_cobranca := 'pendente';
    END IF;
  END IF;

  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.agenda_audiencia_trabalhista_debora()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare
  area text;
begin
  IF TG_OP = 'UPDATE' AND public.so_trocou_cliente(to_jsonb(OLD), to_jsonb(NEW)) THEN RETURN NEW; END IF;
  if new.tipo = 'audiencia'
     and new.processo_id is not null
     and btrim(coalesce(new.responsavel, '')) <> ''
     and position(' / ' in new.responsavel) = 0
     and new.responsavel !~* 'd[eé]bora' then
    select area_direito into area from processos where id = new.processo_id;
    if area = 'trabalhista' then
      new.responsavel := btrim(new.responsavel) || ' / Débora Brito';
    end if;
  end if;
  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.cobranca_gerar_receita()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_forma text;
  v_data date;
begin
  IF TG_OP = 'UPDATE' AND public.so_trocou_cliente(to_jsonb(OLD), to_jsonb(NEW)) THEN RETURN NEW; END IF;
  if new.status is distinct from 'paga' then
    return new;
  end if;

  v_forma := case upper(coalesce(new.forma_pagamento, ''))
    when 'PIX' then 'pix'
    when 'BOLETO' then 'boleto'
    else null
  end;
  v_data := case when new.data_pagamento is null then null
                 else (new.data_pagamento at time zone 'America/Sao_Paulo')::date end;

  if not exists (select 1 from public.financeiro_lancamentos where cobranca_id = new.id) then
    insert into public.financeiro_lancamentos
      (tipo, categoria, cliente_id, processo_id, descricao, valor, vencimento, pagamento_em, status,
       forma_pagamento, parcelas_total, parcela_atual, origem, cobranca_id)
    values
      ('receita', 'Honorários', new.cliente_id, new.processo_id,
       left(new.descricao, 200) || case when new.parcela_total > 1 then ' (parcela ' || new.parcela_numero || '/' || new.parcela_total || ')' else '' end,
       case when new.pagamento_a_conferir then new.valor else coalesce(new.valor_pago, new.valor) end,
       new.data_vencimento,
       case when new.pagamento_a_conferir then null else v_data end,
       case when new.pagamento_a_conferir then 'pendente' else 'pago' end,
       v_forma,
       case when new.parcela_total between 1 and 60 then new.parcela_total else null end,
       case when new.parcela_total between 1 and 60 and new.parcela_numero between 1 and new.parcela_total then new.parcela_numero else null end,
       'boleto-inter', new.id)
    on conflict do nothing;
  elsif new.pagamento_a_conferir = false then
    update public.financeiro_lancamentos
       set status = 'pago',
           valor = coalesce(new.valor_pago, valor),
           pagamento_em = coalesce(v_data, pagamento_em),
           forma_pagamento = coalesce(v_forma, forma_pagamento)
     where cobranca_id = new.id and status = 'pendente';
  end if;
  return new;
end;
$function$
;

-- Onde o cliente é referenciado. Sessões e códigos do portal não se movem (são temporários).
create or replace function public.unificacao_vinculos() returns table(tabela text, coluna text)
language sql immutable set search_path to 'public' as $$
  values ('processos','cliente_id'), ('consultorias','cliente_id'), ('agenda_time_entries','cliente_id'),
    ('agenda_items','cliente_id'), ('documentos','cliente_id'), ('financeiro_lancamentos','cliente_id'),
    ('cobrancas','cliente_id'), ('honorarios_contratos','cliente_id'), ('honorarios_mensais','cliente_id'),
    ('honorarios_extras','cliente_id'), ('grade_pagamento_clientes','cliente_id'), ('inpi_processos','cliente_id'),
    ('emails_cliente','cliente_id'), ('cliente_contatos','cliente_id'), ('contact_interactions','cliente_id'),
    ('leads','cliente_id'), ('crm_socios_oportunidades','cliente_id'), ('marketing_oportunidades','cliente_id'),
    ('monitoramento_documentos','cliente_id'), ('portal_acessos','cliente_id'), ('portal_acessos_log','cliente_id'),
    ('portal_pedidos_acesso','cliente_id'), ('portal_envios','cliente_id'), ('clientes','dono_id')
$$;

create or replace function public.unificacao_prever(p_fica uuid, p_sai uuid) returns jsonb
language plpgsql stable set search_path to 'public' as $$
declare
  f clientes; s clientes; v record; n int; campo text; vf text; vs text;
  df text; ds text; grupo text;
  transferir jsonb := '{}'; ja_tem jsonb := '{}'; preencher jsonb := '{}'; divergencias jsonb := '[]';
  bloqueios text[] := '{}'; avisos text[] := '{}'; faturadas jsonb;
begin
  if p_fica = p_sai then raise exception 'escolha dois cadastros: é o mesmo cadastro'; end if;
  select * into f from clientes where id = p_fica;
  select * into s from clientes where id = p_sai;
  if f.id is null or s.id is null then raise exception 'cadastro não encontrado'; end if;
  if f.arquivado_em is not null or s.arquivado_em is not null then raise exception 'um dos cadastros já está arquivado'; end if;

  df := regexp_replace(coalesce(f.cpf_cnpj, ''), '\D', '', 'g');
  ds := regexp_replace(coalesce(s.cpf_cnpj, ''), '\D', '', 'g');
  grupo := case when df = '' and ds = '' then 'C' when df = '' or ds = '' then 'A' when df = ds then 'B' else 'D' end;
  if grupo = 'C' then
    bloqueios := bloqueios || 'Nenhum dos dois tem CPF/CNPJ: complete o documento antes de unificar.'::text;
  elsif grupo = 'D' then
    bloqueios := bloqueios || 'CPF/CNPJ diferentes: não unificar (pode ser matriz e filial, ou outra pessoa).'::text;
  elsif grupo = 'A' and df = '' then
    bloqueios := bloqueios || 'O cadastro que tem CPF/CNPJ é o que deve ficar: troque a ordem.'::text;
  end if;

  for v in select * from unificacao_vinculos() loop
    execute format('select count(*) from public.%I where %I = $1 and id <> $2', v.tabela, v.coluna) into n using p_sai, p_fica;
    if n > 0 then transferir := transferir || jsonb_build_object(v.tabela, n); end if;
    execute format('select count(*) from public.%I where %I = $1 and id <> $2', v.tabela, v.coluna) into n using p_fica, p_sai;
    if n > 0 then ja_tem := ja_tem || jsonb_build_object(v.tabela, n); end if;
  end loop;

  if exists (select 1 from portal_acessos where cliente_id = p_fica) and exists (select 1 from portal_acessos where cliente_id = p_sai) then
    bloqueios := bloqueios || 'Os dois têm acesso ao portal do cliente: remova um antes.'::text;
  end if;
  if exists (select 1 from honorarios_contratos where cliente_id = p_fica and status = 'ativo')
     and exists (select 1 from honorarios_contratos where cliente_id = p_sai and status = 'ativo') then
    bloqueios := bloqueios || 'Os dois têm contrato de honorários ativo: encerre um antes.'::text;
  end if;
  if exists (select 1 from honorarios_mensais a join honorarios_mensais b on b.competencia = a.competencia
             where a.cliente_id = p_fica and b.cliente_id = p_sai and a.tipo = 'recorrente' and b.tipo = 'recorrente') then
    bloqueios := bloqueios || 'Os dois têm honorário mensal no mesmo mês: resolva antes.'::text;
  end if;
  if exists (select 1 from grade_pagamento_clientes where cliente_id = p_fica)
     and exists (select 1 from grade_pagamento_clientes where cliente_id = p_sai) then
    bloqueios := bloqueios || 'Os dois estão na grade de pagamento: retire um antes.'::text;
  end if;
  if exists (select 1 from cobrancas a join cobrancas b
               on coalesce(a.processo_id, '00000000-0000-0000-0000-000000000000') = coalesce(b.processo_id, '00000000-0000-0000-0000-000000000000')
              and a.data_vencimento = b.data_vencimento and a.parcela_numero = b.parcela_numero
              and a.parcela_total = b.parcela_total and a.valor = b.valor
             where a.cliente_id = p_fica and b.cliente_id = p_sai and a.status <> 'cancelada' and b.status <> 'cancelada') then
    bloqueios := bloqueios || 'Os dois têm a mesma cobrança lançada: cancele uma antes.'::text;
  end if;

  foreach campo in array array['tipo_pessoa','nome_fantasia','email','telefone','celular','cep','endereco','numero','complemento',
      'bairro','cidade','uf','observacoes','socio_representante','responsavel_id','cargo','empresa','tags','data_nascimento',
      'rg','nacionalidade','estado_civil','profissao','dono_id'] loop
    vf := btrim(coalesce(to_jsonb(f)->>campo, ''));
    vs := btrim(coalesce(to_jsonb(s)->>campo, ''));
    if vs in ('', '[]') then continue; end if;
    if campo = 'dono_id' and vs = p_fica::text then continue; end if;
    if campo = 'dono_id' and vf = p_sai::text then vf := ''; end if;  -- apontar para quem sai não é um dado a preservar
    if vf in ('', '[]') then
      preencher := preencher || jsonb_build_object(campo, to_jsonb(s)->campo);
    elsif lower(vf) <> lower(vs) then
      divergencias := divergencias || jsonb_build_object('campo', campo, 'fica', to_jsonb(f)->campo, 'sai', to_jsonb(s)->campo);
    end if;
  end loop;

  select jsonb_build_object('quantidade', count(*), 'valor', coalesce(sum(valor_total), 0)) into faturadas
    from agenda_time_entries where cliente_id = p_sai and status_cobranca = 'faturado';
  if (faturadas->>'quantidade')::int > 0 then
    avisos := avisos || ('Há ' || (faturadas->>'quantidade') || ' hora(s) já faturada(s) no cadastro que sai. Valor, data e situação não mudam, só o cadastro a que pertencem.');
  end if;
  if regexp_replace(sem_acento(f.nome), '[^a-z0-9]', '', 'g') <> regexp_replace(sem_acento(s.nome), '[^a-z0-9]', '', 'g') then
    avisos := avisos || 'Os nomes não são iguais: confira se é o mesmo cliente.'::text;
  end if;
  if length(df) = 11 or length(ds) = 11 or (f.tipo_pessoa = 'fisica' and s.tipo_pessoa = 'fisica') then
    avisos := avisos || 'Pode ser pessoa física: confira se não é homônimo.'::text;
  end if;
  if transferir ? 'portal_acessos' then
    avisos := avisos || 'O acesso ao portal do cliente passa para o cadastro que fica.'::text;
  end if;

  return jsonb_build_object(
    'fica', jsonb_build_object('id', f.id, 'nome', f.nome, 'cpf_cnpj', f.cpf_cnpj, 'criado_em', f.created_at),
    'sai', jsonb_build_object('id', s.id, 'nome', s.nome, 'cpf_cnpj', s.cpf_cnpj, 'criado_em', s.created_at),
    'grupo', grupo, 'transferir', transferir, 'ja_tem', ja_tem, 'preencher', preencher, 'divergencias', divergencias,
    'horas_faturadas', faturadas, 'bloqueios', to_jsonb(bloqueios), 'avisos', to_jsonb(avisos),
    'codigo', md5(concat_ws('|', to_jsonb(f)::text, to_jsonb(s)::text, transferir::text, faturadas::text)));
end $$;

create or replace function public.unificar_clientes(p_fica uuid, p_sai uuid, p_escolhas jsonb, p_usuario uuid, p_codigo text)
returns uuid language plpgsql set search_path to 'public' as $$
declare
  previa jsonb; f clientes; s clientes; novo clientes; v record; d jsonb; ids jsonb;
  movidos jsonb := '{}'; patch jsonb; desmarcados jsonb := '[]'; registro uuid;
begin
  if not exists (select 1 from profiles where id = p_usuario and role in ('socio', 'advogado', 'gerente', 'estagiario') and ativo) then
    raise exception 'só sócio e equipe jurídica podem unificar clientes' using errcode = '42501';
  end if;
  -- quem vê o quê no portal do cliente é decisão de sócio
  if exists (select 1 from portal_acessos where cliente_id in (p_fica, p_sai) and ativo)
     and not exists (select 1 from profiles where id = p_usuario and role = 'socio') then
    raise exception 'um destes cadastros tem acesso ao portal do cliente: só sócio pode unificar' using errcode = '42501';
  end if;
  perform 1 from clientes where id in (p_fica, p_sai) order by id for update;
  previa := unificacao_prever(p_fica, p_sai);
  if jsonb_array_length(previa->'bloqueios') > 0 then
    raise exception '%', (select string_agg(x, ' ') from jsonb_array_elements_text(previa->'bloqueios') x);
  end if;
  if p_codigo is distinct from previa->>'codigo' then
    raise exception 'os dados mudaram desde a conferência: confira o resumo de novo';
  end if;
  patch := previa->'preencher';
  for d in select * from jsonb_array_elements(previa->'divergencias') loop
    if coalesce(p_escolhas->>(d->>'campo'), '') not in ('fica', 'sai') then
      raise exception 'escolha qual valor fica no campo %', d->>'campo';
    end if;
    if p_escolhas->>(d->>'campo') = 'sai' then patch := patch || jsonb_build_object(d->>'campo', d->'sai'); end if;
  end loop;

  select * into f from clientes where id = p_fica;
  select * into s from clientes where id = p_sai;
  perform set_config('app.unificando', 'on', true);

  if f.dono_id = p_sai then
    update clientes set dono_id = nullif(s.dono_id, p_fica) where id = p_fica;
  end if;
  if exists (select 1 from cliente_contatos where cliente_id = p_fica and contato_principal) then
    with m as (update cliente_contatos set contato_principal = false where cliente_id = p_sai and contato_principal returning id)
      select coalesce(jsonb_agg(id), '[]') into desmarcados from m;
  end if;

  for v in select * from unificacao_vinculos() loop
    execute format('with m as (update public.%I set %I = $1 where %I = $2 and id <> $1 returning id) select coalesce(jsonb_agg(id), ''[]'') from m',
                   v.tabela, v.coluna, v.coluna) into ids using p_fica, p_sai;
    if jsonb_array_length(ids) > 0 then movidos := movidos || jsonb_build_object(v.tabela || '.' || v.coluna, ids); end if;
  end loop;

  select * into novo from clientes where id = p_fica;
  novo := jsonb_populate_record(novo, patch);
  update clientes set tipo_pessoa = novo.tipo_pessoa, nome_fantasia = novo.nome_fantasia, email = novo.email,
    telefone = novo.telefone, celular = novo.celular, cep = novo.cep, endereco = novo.endereco, numero = novo.numero,
    complemento = novo.complemento, bairro = novo.bairro, cidade = novo.cidade, uf = novo.uf, observacoes = novo.observacoes,
    socio_representante = novo.socio_representante, responsavel_id = novo.responsavel_id, cargo = novo.cargo,
    empresa = novo.empresa, tags = novo.tags, data_nascimento = novo.data_nascimento, rg = novo.rg,
    nacionalidade = novo.nacionalidade, estado_civil = novo.estado_civil, profissao = novo.profissao, dono_id = novo.dono_id
  where id = p_fica;

  update clientes set arquivado_em = now(), substituido_por = p_fica, ativo = false where id = p_sai;
  -- quem estava conectado ao portal entra de novo
  update portal_sessoes set revogada_em = now() where cliente_id in (p_fica, p_sai) and revogada_em is null;
  update portal_codigos set invalidado_em = now() where cliente_id in (p_fica, p_sai) and usado_em is null and invalidado_em is null;

  insert into clientes_unificacoes(feito_por, cliente_fica, cliente_sai, movidos, completados, fica_antes, sai_antes, contatos_desmarcados)
    values (p_usuario, p_fica, p_sai, movidos, patch, to_jsonb(f), to_jsonb(s), desmarcados)
    returning id into registro;
  perform set_config('app.unificando', 'off', true);
  return registro;
end $$;

create or replace function public.desfazer_unificacao(p_id uuid, p_usuario uuid)
returns jsonb language plpgsql set search_path to 'public' as $$
declare
  u clientes_unificacoes; f clientes; novo clientes; chave text; ids jsonb; tabela text; coluna text;
  campo text; voltaram int; faltaram int := 0; mantidos text[] := '{}'; restaurar jsonb := '{}';
begin
  if not exists (select 1 from profiles where id = p_usuario and role in ('socio', 'advogado', 'gerente', 'estagiario') and ativo) then
    raise exception 'só sócio e equipe jurídica podem desfazer uma unificação' using errcode = '42501';
  end if;
  select * into u from clientes_unificacoes where id = p_id for update;
  if u.id is null then raise exception 'unificação não encontrada'; end if;
  if u.desfeito_em is not null then raise exception 'esta unificação já foi desfeita'; end if;
  if exists (select 1 from portal_acessos where cliente_id in (u.cliente_fica, u.cliente_sai) and ativo)
     and not exists (select 1 from profiles where id = p_usuario and role = 'socio') then
    raise exception 'um destes cadastros tem acesso ao portal do cliente: só sócio pode desfazer' using errcode = '42501';
  end if;
  perform 1 from clientes where id in (u.cliente_fica, u.cliente_sai) order by id for update;
  select * into f from clientes where id = u.cliente_fica;
  if f.arquivado_em is not null then
    raise exception 'o cadastro que ficou foi unificado depois em outro: desfaça primeiro a unificação mais recente';
  end if;
  perform set_config('app.unificando', 'on', true);

  -- reativa primeiro o que saiu, para os vínculos voltarem a ele
  update clientes set arquivado_em = null, substituido_por = null, ativo = (u.sai_antes->>'ativo')::boolean where id = u.cliente_sai;

  for chave, ids in select * from jsonb_each(u.movidos) loop
    tabela := split_part(chave, '.', 1); coluna := split_part(chave, '.', 2);
    if not exists (select 1 from unificacao_vinculos() x where x.tabela = split_part(chave, '.', 1) and x.coluna = split_part(chave, '.', 2)) then
      raise exception 'vínculo desconhecido: %', chave;
    end if;
    execute format('update public.%I set %I = $1 where %I = $2 and id::text in (select jsonb_array_elements_text($3))', tabela, coluna, coluna)
      using u.cliente_sai, u.cliente_fica, ids;
    get diagnostics voltaram = row_count;
    faltaram := faltaram + jsonb_array_length(ids) - voltaram;
  end loop;
  update cliente_contatos set contato_principal = true
    where id::text in (select jsonb_array_elements_text(u.contatos_desmarcados)) and cliente_id = u.cliente_sai;

  -- devolve só o campo que ninguém mexeu depois
  select * into f from clientes where id = u.cliente_fica;
  for campo in select jsonb_object_keys(u.completados) loop
    if (to_jsonb(f)->campo) is not distinct from (u.completados->campo) then
      restaurar := restaurar || jsonb_build_object(campo, u.fica_antes->campo);
    else
      mantidos := mantidos || campo;
    end if;
  end loop;
  if (u.fica_antes->>'dono_id') = u.cliente_sai::text then
    restaurar := restaurar || jsonb_build_object('dono_id', u.fica_antes->'dono_id');
  end if;
  novo := jsonb_populate_record(f, restaurar);
  update clientes set tipo_pessoa = novo.tipo_pessoa, nome_fantasia = novo.nome_fantasia, email = novo.email,
    telefone = novo.telefone, celular = novo.celular, cep = novo.cep, endereco = novo.endereco, numero = novo.numero,
    complemento = novo.complemento, bairro = novo.bairro, cidade = novo.cidade, uf = novo.uf, observacoes = novo.observacoes,
    socio_representante = novo.socio_representante, responsavel_id = novo.responsavel_id, cargo = novo.cargo,
    empresa = novo.empresa, tags = novo.tags, data_nascimento = novo.data_nascimento, rg = novo.rg,
    nacionalidade = novo.nacionalidade, estado_civil = novo.estado_civil, profissao = novo.profissao, dono_id = novo.dono_id
  where id = u.cliente_fica;

  update portal_sessoes set revogada_em = now() where cliente_id in (u.cliente_fica, u.cliente_sai) and revogada_em is null;
  update portal_codigos set invalidado_em = now() where cliente_id in (u.cliente_fica, u.cliente_sai) and usado_em is null and invalidado_em is null;
  update clientes_unificacoes set desfeito_em = now(), desfeito_por = p_usuario where id = p_id;
  perform set_config('app.unificando', 'off', true);
  return jsonb_build_object('nao_voltaram', faltaram, 'campos_mantidos', to_jsonb(mantidos));
end $$;

-- Arquivado não aparece em nenhuma busca, nem na que inclui inativos
CREATE OR REPLACE FUNCTION public.clientes_ids_busca(q text, lim integer DEFAULT 20, tipo text DEFAULT NULL::text, inativos boolean DEFAULT false)
 RETURNS SETOF uuid
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  with t as (
    select public.sem_acento(trim(q)) as txt,
           array_remove(string_to_array(public.sem_acento(trim(q)), ' '), '') as toks
  ),
  c as (
    select cl.id, cl.nome,
           public.sem_acento(cl.nome) as n,
           public.sem_acento(coalesce(cl.nome_fantasia, '')) as f,
           public.sem_acento(coalesce(cl.socio_representante, '')) as s
    from clientes cl
    where cl.arquivado_em is null and (inativos or cl.ativo = true) and (tipo is null or cl.tipo_contato = tipo)
  )
  select c.id
  from c, t
  where t.txt <> ''
    and (
      select bool_and(strpos(c.n || ' ' || c.f || ' ' || c.s, tok) > 0) from unnest(t.toks) as tok
    )
  order by
    case when c.n like t.txt || '%' then 0
         when strpos(c.n, t.txt) > 0 then 1
         when c.f like t.txt || '%' then 2
         else 3 end,
    c.nome
  limit greatest(lim, 1)
$function$
;

revoke execute on function public.unificacao_prever(uuid, uuid), public.unificar_clientes(uuid, uuid, jsonb, uuid, text),
  public.desfazer_unificacao(uuid, uuid), public.unificacao_vinculos() from public, anon, authenticated;
grant execute on function public.unificacao_prever(uuid, uuid), public.unificar_clientes(uuid, uuid, jsonb, uuid, text),
  public.desfazer_unificacao(uuid, uuid), public.unificacao_vinculos() to service_role;
