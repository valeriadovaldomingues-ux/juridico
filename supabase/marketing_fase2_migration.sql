-- ═════════════════════════════════════════════════════════════════════════════
-- Marketing & Inteligência Comercial — FASE 2 (funil comercial)
--
-- ⚠️  SÓ APLICAR COM AUTORIZAÇÃO EXPRESSA DA VALÉRIA.
--
-- Pré-requisito: marketing_fase1_migration.sql já aplicada.
-- Aditivo: cria tabelas/funções/view novas com prefixo marketing_; só altera
-- constraints de tabelas marketing_* (aceitar a fonte 'importado_planilha').
-- NÃO toca em leads, crm_socios_*, clientes, cobrancas nem honorarios_contratos
-- (só referencia clientes e honorarios_contratos por chave estrangeira).
--
-- Quem acessa o funil: sócio e comercial (RLS no banco). Dinheiro de marketing
-- (campanhas, investimentos, orçamento) continua SÓ de sócio; o comercial enxerga
-- apenas a view marketing_campanhas_comercial (nome, canal, serviço, situação).
-- ═════════════════════════════════════════════════════════════════════════════

-- Fonte "importado_planilha": relatório baixado da plataforma e importado por CSV/XLSX.
alter table public.marketing_campanhas    drop constraint if exists marketing_camp_fonte_ck;
alter table public.marketing_campanhas    add  constraint marketing_camp_fonte_ck
  check (metricas_fonte is null or metricas_fonte in ('manual','importado_planilha','importado_oficial'));
alter table public.marketing_investimentos drop constraint if exists marketing_inv_fonte_ck;
alter table public.marketing_investimentos add  constraint marketing_inv_fonte_ck
  check (fonte in ('manual','importado_planilha','importado_oficial'));

-- ── 1. Oportunidades (funil de 14 etapas) ────────────────────────────────────
create table if not exists public.marketing_oportunidades (
  id                  uuid primary key default gen_random_uuid(),
  nome                text not null,                                -- potencial cliente
  empresa             text,
  telefone            text,
  email               text,
  data_entrada        date not null default current_date,
  canal_id            uuid references public.marketing_canais(id) on delete set null,     -- origem do contato
  campanha_id         uuid references public.marketing_campanhas(id) on delete set null,  -- campanha de origem
  servico_juridico    text,
  responsavel_id      uuid references public.profiles(id) on delete set null,
  valor_estimado      numeric(14,2),                                -- honorários estimados
  valor_proposta      numeric(14,2),                                -- honorários propostos
  valor_contratado    numeric(14,2),                                -- honorários contratados (ao fechar)
  probabilidade       smallint,
  proxima_acao        text,
  proxima_acao_data   date,
  ultimo_contato_em   timestamptz,
  etapa               text not null default 'novo_contato',
  etapa_desde         timestamptz not null default now(),
  motivo_perda        text,
  motivo_perda_detalhe text,
  data_fechamento     date,
  cliente_id          uuid references public.clientes(id) on delete set null,
  contrato_id         uuid references public.honorarios_contratos(id) on delete set null,
  observacoes         text,
  criado_por          uuid references public.profiles(id) on delete set null,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  constraint marketing_op_etapa_ck check (etapa in (
    'novo_contato','aguardando_primeiro_atendimento','contato_realizado','lead_em_qualificacao',
    'lead_qualificado','reuniao_agendada','reuniao_realizada','proposta_em_elaboracao',
    'proposta_enviada','em_negociacao','contrato_fechado','contrato_perdido',
    'lead_desqualificado','follow_up_futuro')),
  constraint marketing_op_motivo_ck check (motivo_perda is null or motivo_perda in (
    'preco','concorrente','sem_retorno_cliente','sem_retorno_escritorio','demora_atendimento',
    'servico_incompativel','sem_capacidade_financeira','falta_interesse','proposta_recusada',
    'contratacao_postergada','outro')),
  -- Perda/desqualificação EXIGE motivo; "outro" exige justificativa; outras etapas não têm motivo.
  constraint marketing_op_perda_ck check (
    (etapa in ('contrato_perdido','lead_desqualificado') and motivo_perda is not null
       and (motivo_perda <> 'outro' or coalesce(trim(motivo_perda_detalhe),'') <> ''))
    or (etapa not in ('contrato_perdido','lead_desqualificado') and motivo_perda is null)),
  -- Contrato fechado EXIGE o valor contratado (honorário contratado ≠ proposto).
  constraint marketing_op_fechado_ck check (etapa <> 'contrato_fechado' or valor_contratado is not null),
  constraint marketing_op_prob_ck check (probabilidade is null or probabilidade between 0 and 100),
  constraint marketing_op_valores_ck check (
    coalesce(valor_estimado,0) >= 0 and coalesce(valor_proposta,0) >= 0 and coalesce(valor_contratado,0) >= 0)
);
create index if not exists marketing_op_etapa_idx    on public.marketing_oportunidades (etapa);
create index if not exists marketing_op_campanha_idx on public.marketing_oportunidades (campanha_id);
create index if not exists marketing_op_canal_idx    on public.marketing_oportunidades (canal_id);
create index if not exists marketing_op_cliente_idx  on public.marketing_oportunidades (cliente_id) where cliente_id is not null;

-- ── 2. Permanência em cada etapa (preenchida por trigger; ninguém edita) ────
create table if not exists public.marketing_oportunidade_etapas (
  id               bigint generated always as identity primary key,
  oportunidade_id  uuid not null references public.marketing_oportunidades(id) on delete restrict,
  etapa            text not null,
  entrou_em        timestamptz not null default now(),
  saiu_em          timestamptz,
  usuario_id       uuid
);
create index if not exists marketing_op_etapas_idx on public.marketing_oportunidade_etapas (oportunidade_id, entrou_em);

-- ── 3. Interações (só-inclusão) ──────────────────────────────────────────────
create table if not exists public.marketing_oportunidade_interacoes (
  id               uuid primary key default gen_random_uuid(),
  oportunidade_id  uuid not null references public.marketing_oportunidades(id) on delete restrict,
  tipo             text not null,
  descricao        text not null,
  data_interacao   timestamptz not null default now(),
  autor_id         uuid references public.profiles(id) on delete set null,
  created_at       timestamptz not null default now(),
  constraint marketing_op_inter_tipo_ck check (tipo in ('ligacao','reuniao','whatsapp','email','nota'))
);
create index if not exists marketing_op_inter_idx on public.marketing_oportunidade_interacoes (oportunidade_id, data_interacao desc);

-- ── 4. Triggers ──────────────────────────────────────────────────────────────
create or replace function public.marketing_op_antes()
returns trigger language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.etapa_desde := now();
  elsif new.etapa is distinct from old.etapa then
    new.etapa_desde := now();
  end if;
  if new.etapa = 'contrato_fechado' then
    new.data_fechamento := coalesce(new.data_fechamento, current_date);
  else
    new.data_fechamento := null;
  end if;
  new.updated_at := now();
  return new;
end; $$;

create or replace function public.marketing_op_depois()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    insert into public.marketing_oportunidade_etapas (oportunidade_id, etapa, entrou_em, usuario_id)
    values (new.id, new.etapa, new.etapa_desde, auth.uid());
  elsif new.etapa is distinct from old.etapa then
    update public.marketing_oportunidade_etapas set saiu_em = new.etapa_desde
      where oportunidade_id = new.id and saiu_em is null;
    insert into public.marketing_oportunidade_etapas (oportunidade_id, etapa, entrou_em, usuario_id)
    values (new.id, new.etapa, new.etapa_desde, auth.uid());
  end if;
  return new;
end; $$;
revoke all on function public.marketing_op_depois() from public, anon, authenticated;

create or replace function public.marketing_op_interacao_depois()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.marketing_oportunidades
     set ultimo_contato_em = greatest(coalesce(ultimo_contato_em, new.data_interacao), new.data_interacao)
   where id = new.oportunidade_id;
  return new;
end; $$;
revoke all on function public.marketing_op_interacao_depois() from public, anon, authenticated;

drop trigger if exists trg_marketing_op_antes on public.marketing_oportunidades;
create trigger trg_marketing_op_antes before insert or update on public.marketing_oportunidades
  for each row execute function public.marketing_op_antes();
drop trigger if exists trg_marketing_op_depois on public.marketing_oportunidades;
create trigger trg_marketing_op_depois after insert or update on public.marketing_oportunidades
  for each row execute function public.marketing_op_depois();
drop trigger if exists trg_marketing_op_auditoria on public.marketing_oportunidades;
create trigger trg_marketing_op_auditoria after insert or update on public.marketing_oportunidades
  for each row execute function public.marketing_auditar();
drop trigger if exists trg_marketing_op_inter_depois on public.marketing_oportunidade_interacoes;
create trigger trg_marketing_op_inter_depois after insert on public.marketing_oportunidade_interacoes
  for each row execute function public.marketing_op_interacao_depois();

-- ── 5. Segurança: sócio e comercial no funil; nunca DELETE ───────────────────
create or replace function public.marketing_pode_funil()
returns boolean language sql stable set search_path = public as $$
  select coalesce(public.current_user_role() in ('socio','comercial'), false)
$$;

alter table public.marketing_oportunidades          enable row level security;
alter table public.marketing_oportunidade_etapas    enable row level security;
alter table public.marketing_oportunidade_interacoes enable row level security;
revoke all on public.marketing_oportunidades, public.marketing_oportunidade_etapas,
  public.marketing_oportunidade_interacoes from anon, authenticated;

drop policy if exists funil_socio_comercial on public.marketing_oportunidades;
create policy funil_socio_comercial on public.marketing_oportunidades for all to authenticated
  using (public.marketing_pode_funil()) with check (public.marketing_pode_funil());
drop policy if exists funil_socio_comercial on public.marketing_oportunidade_interacoes;
create policy funil_socio_comercial on public.marketing_oportunidade_interacoes for all to authenticated
  using (public.marketing_pode_funil()) with check (public.marketing_pode_funil());
drop policy if exists funil_le on public.marketing_oportunidade_etapas;
create policy funil_le on public.marketing_oportunidade_etapas for select to authenticated
  using (public.marketing_pode_funil());

grant select, insert, update on public.marketing_oportunidades to authenticated;
grant select, insert on public.marketing_oportunidade_interacoes to authenticated;
grant select on public.marketing_oportunidade_etapas to authenticated;

-- ── 6. Visão para o comercial: campanhas SEM nenhum dado financeiro ─────────
-- (a view roda com os privilégios do dono, por isso filtra o papel explicitamente)
create or replace view public.marketing_campanhas_comercial as
  select c.id, c.nome, c.canal_id, k.nome as canal_nome, c.servico_juridico, c.status
    from public.marketing_campanhas c
    join public.marketing_canais k on k.id = c.canal_id
   where public.marketing_pode_funil();
revoke all on public.marketing_campanhas_comercial from anon, authenticated;
grant select on public.marketing_campanhas_comercial to authenticated;

-- Leitura do que o funil precisa de canais (nome) para o comercial: só id e nome.
create or replace view public.marketing_canais_comercial as
  select k.id, k.nome from public.marketing_canais k where public.marketing_pode_funil();
revoke all on public.marketing_canais_comercial from anon, authenticated;
grant select on public.marketing_canais_comercial to authenticated;

-- ── 7. Limites dos alertas do funil (editáveis pelos sócios) ────────────────
insert into public.marketing_config (chave, valor, descricao) values
  ('dias_lead_sem_contato',     3, 'Lead novo sem nenhum contato há mais de N dias'),
  ('dias_proposta_sem_retorno', 7, 'Proposta enviada sem retorno há mais de N dias')
on conflict (chave) do nothing;

-- Desfazer (só se ninguém usar mais):
--   drop view if exists public.marketing_campanhas_comercial, public.marketing_canais_comercial;
--   drop table if exists public.marketing_oportunidade_interacoes, public.marketing_oportunidade_etapas, public.marketing_oportunidades cascade;
--   drop function if exists public.marketing_op_antes(), public.marketing_op_depois(), public.marketing_op_interacao_depois(), public.marketing_pode_funil();
