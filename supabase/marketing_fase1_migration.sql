-- ═════════════════════════════════════════════════════════════════════════════
-- Marketing & Inteligência Comercial — FASE 1 (controle e transparência)
--
-- ⚠️  SÓ APLICAR COM AUTORIZAÇÃO EXPRESSA DA VALÉRIA. Até lá, /marketing mostra
--     "módulo aguardando ativação" (não dá erro).
--
-- 100% aditivo e idempotente: cria tabelas novas com prefixo marketing_, funções
-- marketing_*, um bucket privado e policies SÓ para elas. Não altera, não lê e
-- não apaga nenhuma tabela existente (leads e crm_socios_* ficam intactos).
--
-- Quem acessa: SÓ sócios (current_user_role() = 'socio'), no banco, mesmo via
-- PostgREST direto. O papel "comercial" entra no módulo na Fase 2 (funil), por
-- uma view sem colunas financeiras — nunca pelas tabelas de dinheiro.
--
-- Regras de integridade:
--   • nada de DELETE para o usuário comum em campanhas, investimentos, orçamentos,
--     solicitações, respostas e auditoria (cancela-se por status; histórico é só-inclusão);
--   • métricas das campanhas são NULL = "não informado". Zero é um dado; NULL não é.
--
-- Pré-requisitos (já existem): public.profiles, public.current_user_role().
-- Desfazer (só se ninguém usar): ver o fim do arquivo.
-- ═════════════════════════════════════════════════════════════════════════════

-- ── 1. Canais ────────────────────────────────────────────────────────────────
create table if not exists public.marketing_canais (
  id                 uuid primary key default gen_random_uuid(),
  nome               text not null,
  tipo               text not null default 'outro',
  paga               boolean not null default false,        -- tem investimento em mídia?
  situacao           text not null default 'em_analise',
  responsavel_id     uuid references public.profiles(id) on delete set null,
  fonte_informacoes  text,                                  -- de onde vêm os números deste canal
  observacoes        text,
  criado_por         uuid references public.profiles(id) on delete set null,
  atualizado_por     uuid references public.profiles(id) on delete set null,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  constraint marketing_canais_tipo_ck check (tipo in (
    'meta_ads','google_ads','chatgpt_ads','linkedin','youtube','instagram_organico',
    'google_organico','site','indicacoes','eventos','email_marketing','outro')),
  constraint marketing_canais_situacao_ck check (situacao in (
    'em_analise','planejado','ativo','pausado','encerrado'))
);
create unique index if not exists marketing_canais_nome_uk on public.marketing_canais (lower(nome));

-- ── 2. Campanhas ─────────────────────────────────────────────────────────────
-- Métricas NULL = não informado. A lista nao_aplicavel marca campos que não se aplicam
-- àquela campanha (ex.: "impressoes" numa indicação). metricas_fonte diz de onde vieram.
create table if not exists public.marketing_campanhas (
  id                       uuid primary key default gen_random_uuid(),
  canal_id                 uuid not null references public.marketing_canais(id) on delete restrict,
  nome                     text not null,
  objetivo                 text,
  servico_juridico         text,                            -- área / produto anunciado
  publico_alvo             text,
  regiao                   text,
  responsavel_id           uuid references public.profiles(id) on delete set null,
  agencia_prestador        text,
  data_inicio              date,
  data_prevista_fim        date,
  orcamento_diario         numeric(14,2),
  orcamento_total          numeric(14,2),
  status                   text not null default 'em_planejamento',
  -- resultados (NULL = não informado)
  impressoes               integer,
  alcance                  integer,
  cliques                  integer,
  leads                    integer,
  leads_qualificados       integer,
  reunioes                 integer,
  propostas                integer,
  contratos                integer,
  receita_gerada           numeric(14,2),
  -- transparência
  nao_aplicavel            text[] not null default '{}',
  metricas_fonte           text,                            -- 'manual' | 'importado_oficial'
  metricas_atualizadas_em  timestamptz,
  metricas_atualizadas_por uuid references public.profiles(id) on delete set null,
  criativos                text,
  link_plataforma          text,
  observacoes              text,
  conformidade             jsonb not null default '{}'::jsonb, -- checklist OAB/plataforma (aprovação humana)
  criado_por               uuid references public.profiles(id) on delete set null,
  atualizado_por           uuid references public.profiles(id) on delete set null,
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now(),
  constraint marketing_camp_status_ck check (status in (
    'em_planejamento','aguardando_aprovacao','aprovada','ativa','pausada',
    'encerrada','cancelada','aguardando_informacoes')),
  constraint marketing_camp_fonte_ck check (metricas_fonte is null or metricas_fonte in ('manual','importado_oficial')),
  constraint marketing_camp_valores_ck check (
    coalesce(orcamento_diario,0) >= 0 and coalesce(orcamento_total,0) >= 0 and coalesce(receita_gerada,0) >= 0
    and coalesce(impressoes,0) >= 0 and coalesce(alcance,0) >= 0 and coalesce(cliques,0) >= 0
    and coalesce(leads,0) >= 0 and coalesce(leads_qualificados,0) >= 0 and coalesce(reunioes,0) >= 0
    and coalesce(propostas,0) >= 0 and coalesce(contratos,0) >= 0),
  constraint marketing_camp_funil_ck check (
    (leads_qualificados is null or leads is null or leads_qualificados <= leads)
    and (contratos is null or propostas is null or contratos <= propostas)),
  constraint marketing_camp_datas_ck check (data_prevista_fim is null or data_inicio is null or data_prevista_fim >= data_inicio)
);
create index if not exists marketing_camp_canal_idx  on public.marketing_campanhas (canal_id);
create index if not exists marketing_camp_status_idx on public.marketing_campanhas (status);

-- ── 3. Investimentos (livro-razão: cada gasto é uma linha; nada se apaga) ────
create table if not exists public.marketing_investimentos (
  id               uuid primary key default gen_random_uuid(),
  campanha_id      uuid references public.marketing_campanhas(id) on delete restrict,
  canal_id         uuid not null references public.marketing_canais(id) on delete restrict,
  data             date not null,
  valor            numeric(14,2) not null,
  descricao        text,
  fonte            text not null default 'manual',          -- 'manual' | 'importado_oficial'
  situacao         text not null default 'informado',       -- informado → validado (financeiro) | estornado
  validado_por     uuid references public.profiles(id) on delete set null,
  validado_em      timestamptz,
  estorno_motivo   text,
  criado_por       uuid references public.profiles(id) on delete set null,
  created_at       timestamptz not null default now(),
  constraint marketing_inv_valor_ck   check (valor >= 0),
  constraint marketing_inv_fonte_ck   check (fonte in ('manual','importado_oficial')),
  constraint marketing_inv_situ_ck    check (situacao in ('informado','validado','estornado')),
  constraint marketing_inv_estorno_ck check (situacao <> 'estornado' or coalesce(trim(estorno_motivo),'') <> '')
);
create index if not exists marketing_inv_campanha_idx on public.marketing_investimentos (campanha_id);
create index if not exists marketing_inv_canal_data_idx on public.marketing_investimentos (canal_id, data);

-- ── 4. Orçamento mensal (só-inclusão: cada mudança é uma linha, com justificativa) ──
create table if not exists public.marketing_orcamentos (
  id               uuid primary key default gen_random_uuid(),
  mes              date not null,                           -- sempre o dia 1 do mês
  canal_id         uuid references public.marketing_canais(id) on delete restrict, -- NULL = orçamento total do mês
  valor_aprovado   numeric(14,2) not null,
  justificativa    text,
  aprovado_por     uuid not null references public.profiles(id) on delete restrict,
  aprovado_em      timestamptz not null default now(),
  constraint marketing_orc_mes_ck   check (mes = date_trunc('month', mes)::date),
  constraint marketing_orc_valor_ck check (valor_aprovado >= 0)
);
create index if not exists marketing_orc_mes_idx on public.marketing_orcamentos (mes, canal_id, aprovado_em desc);

-- ── 5. Solicitações dos sócios (+ respostas) ─────────────────────────────────
-- "Em atraso" não é gravado: é calculado (prazo vencido e sem resposta/conclusão).
create table if not exists public.marketing_solicitacoes (
  id               uuid primary key default gen_random_uuid(),
  autor_id         uuid not null references public.profiles(id) on delete restrict,
  destinatario_id  uuid references public.profiles(id) on delete set null,
  assunto          text not null,
  descricao        text,
  prazo            date,
  prioridade       text not null default 'media',
  status           text not null default 'pendente',
  visualizada_em   timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint marketing_sol_prio_ck   check (prioridade in ('baixa','media','alta','urgente')),
  constraint marketing_sol_status_ck check (status in ('pendente','visualizada','em_andamento','respondida','concluida'))
);
create table if not exists public.marketing_solicitacao_respostas (
  id               uuid primary key default gen_random_uuid(),
  solicitacao_id   uuid not null references public.marketing_solicitacoes(id) on delete restrict,
  autor_id         uuid not null references public.profiles(id) on delete restrict,
  texto            text not null,
  created_at       timestamptz not null default now()
);
create index if not exists marketing_sol_resp_idx on public.marketing_solicitacao_respostas (solicitacao_id, created_at);

-- ── 6. Anexos (comprovantes, relatórios das plataformas, criativos) ──────────
create table if not exists public.marketing_anexos (
  id               uuid primary key default gen_random_uuid(),
  entidade         text not null,                           -- campanha | investimento | solicitacao | canal
  entidade_id      uuid not null,
  categoria        text not null default 'outro',           -- comprovante | relatorio | criativo | outro
  nome             text not null,
  caminho          text not null,                           -- no bucket marketing-anexos
  tipo_mime        text,
  tamanho_bytes    bigint,
  enviado_por      uuid references public.profiles(id) on delete set null,
  created_at       timestamptz not null default now(),
  constraint marketing_anexos_entidade_ck  check (entidade in ('campanha','investimento','solicitacao','canal')),
  constraint marketing_anexos_categoria_ck check (categoria in ('comprovante','relatorio','criativo','outro'))
);
create index if not exists marketing_anexos_entidade_idx on public.marketing_anexos (entidade, entidade_id);

-- ── 7. Configuração dos alertas (limites editáveis pelos sócios) ─────────────
create table if not exists public.marketing_config (
  chave            text primary key,
  valor            numeric not null,
  descricao        text,
  atualizado_por   uuid references public.profiles(id) on delete set null,
  updated_at       timestamptz not null default now()
);
insert into public.marketing_config (chave, valor, descricao) values
  ('dias_sem_atualizacao',       7,  'Campanha ativa sem atualização há mais de N dias'),
  ('orcamento_alerta_percentual', 80, 'Avisar quando o orçamento utilizado passar de N%')
on conflict (chave) do nothing;

-- ── 8. Histórico / auditoria (só-inclusão) ───────────────────────────────────
create table if not exists public.marketing_historico (
  id               bigint generated always as identity primary key,
  tabela           text not null,
  registro_id      uuid,
  acao             text not null,                           -- INSERT | UPDATE
  alteracoes       jsonb not null default '{}'::jsonb,      -- UPDATE: {campo:{de,para}}; INSERT: valores iniciais
  usuario_id       uuid,
  em               timestamptz not null default now()
);
create index if not exists marketing_hist_registro_idx on public.marketing_historico (tabela, registro_id, em desc);

-- Trigger de auditoria genérico. SECURITY DEFINER: grava mesmo com RLS, e o usuário não consegue
-- forjar nem apagar linhas (não há policy de escrita na tabela de histórico).
create or replace function public.marketing_auditar()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  novo jsonb := to_jsonb(new);
  antigo jsonb;
  mudancas jsonb := '{}'::jsonb;
  k text;
begin
  if tg_op = 'UPDATE' then
    antigo := to_jsonb(old);
    for k in select jsonb_object_keys(novo) loop
      if k not in ('updated_at') and (antigo -> k) is distinct from (novo -> k) then
        mudancas := mudancas || jsonb_build_object(k, jsonb_build_object('de', antigo -> k, 'para', novo -> k));
      end if;
    end loop;
    if mudancas = '{}'::jsonb then return new; end if;
  else
    mudancas := novo;
  end if;
  insert into public.marketing_historico (tabela, registro_id, acao, alteracoes, usuario_id)
  values (tg_table_name, (novo ->> 'id')::uuid, tg_op, mudancas, auth.uid());
  return new;
end;
$$;
revoke all on function public.marketing_auditar() from public, anon, authenticated;

create or replace function public.marketing_set_updated_at()
returns trigger language plpgsql set search_path = public as $$
begin new.updated_at = now(); return new; end; $$;

do $$
declare t text;
begin
  foreach t in array array['marketing_canais','marketing_campanhas','marketing_solicitacoes'] loop
    execute format('drop trigger if exists trg_%s_updated_at on public.%s', t, t);
    execute format('create trigger trg_%s_updated_at before update on public.%s for each row execute function public.marketing_set_updated_at()', t, t);
  end loop;
  foreach t in array array['marketing_canais','marketing_campanhas','marketing_investimentos','marketing_orcamentos','marketing_solicitacoes'] loop
    execute format('drop trigger if exists trg_%s_auditoria on public.%s', t, t);
    execute format('create trigger trg_%s_auditoria after insert or update on public.%s for each row execute function public.marketing_auditar()', t, t);
  end loop;
end $$;

-- marketing_config não tem coluna id: o histórico dela usa registro_id nulo.
create or replace function public.marketing_auditar_config()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and new.valor is distinct from old.valor then
    insert into public.marketing_historico (tabela, registro_id, acao, alteracoes, usuario_id)
    values ('marketing_config', null, 'UPDATE',
            jsonb_build_object(new.chave, jsonb_build_object('de', old.valor, 'para', new.valor)), auth.uid());
  end if;
  return new;
end; $$;
revoke all on function public.marketing_auditar_config() from public, anon, authenticated;
drop trigger if exists trg_marketing_config_auditoria on public.marketing_config;
create trigger trg_marketing_config_auditoria after update on public.marketing_config
  for each row execute function public.marketing_auditar_config();

-- ── 9. Segurança: RLS de verdade (só sócio) ──────────────────────────────────
do $$
declare t text;
begin
  foreach t in array array['marketing_canais','marketing_campanhas','marketing_investimentos','marketing_orcamentos',
    'marketing_solicitacoes','marketing_solicitacao_respostas','marketing_anexos','marketing_config','marketing_historico'] loop
    execute format('alter table public.%s enable row level security', t);
    execute format('revoke all on public.%s from anon, authenticated', t);
  end loop;
end $$;

-- Leitura + inclusão + edição para sócios; NUNCA delete (nenhum GRANT de DELETE).
do $$
declare t text;
begin
  foreach t in array array['marketing_canais','marketing_campanhas','marketing_investimentos','marketing_orcamentos',
    'marketing_solicitacoes','marketing_solicitacao_respostas','marketing_anexos','marketing_config'] loop
    execute format('drop policy if exists somente_socio on public.%s', t);
    execute format($p$create policy somente_socio on public.%s for all to authenticated
      using (public.current_user_role() = 'socio') with check (public.current_user_role() = 'socio')$p$, t);
  end loop;
end $$;
grant select, insert, update on public.marketing_canais, public.marketing_campanhas, public.marketing_investimentos,
  public.marketing_solicitacoes, public.marketing_config to authenticated;
-- orçamentos, respostas e anexos: só-inclusão (sem update).
grant select, insert on public.marketing_orcamentos, public.marketing_solicitacao_respostas, public.marketing_anexos to authenticated;

-- Histórico: sócios só LEEM. Quem escreve é o trigger (security definer).
drop policy if exists somente_socio_le on public.marketing_historico;
create policy somente_socio_le on public.marketing_historico for select to authenticated
  using (public.current_user_role() = 'socio');
grant select on public.marketing_historico to authenticated;

-- ── 10. Arquivos privados (comprovantes, relatórios, criativos) ──────────────
insert into storage.buckets (id, name, public, file_size_limit)
values ('marketing-anexos', 'marketing-anexos', false, 26214400)   -- 25 MB
on conflict (id) do nothing;

-- ── 11. Canais iniciais (catálogo, sem números) ──────────────────────────────
insert into public.marketing_canais (nome, tipo, paga, situacao) values
  ('Meta Ads — Instagram e Facebook', 'meta_ads',           true,  'em_analise'),
  ('Google Ads',                       'google_ads',         true,  'em_analise'),
  ('Publicidade no ChatGPT/OpenAI',    'chatgpt_ads',        true,  'em_analise'),
  ('LinkedIn',                         'linkedin',           true,  'em_analise'),
  ('YouTube',                          'youtube',            true,  'em_analise'),
  ('Instagram orgânico',               'instagram_organico', false, 'em_analise'),
  ('Google orgânico',                  'google_organico',    false, 'em_analise'),
  ('Site institucional',               'site',               false, 'em_analise'),
  ('Indicações',                       'indicacoes',         false, 'em_analise'),
  ('Eventos e networking',             'eventos',            false, 'em_analise'),
  ('E-mail marketing',                 'email_marketing',    false, 'em_analise')
on conflict do nothing;

-- Desfazer (só se ninguém usar mais):
--   drop table if exists public.marketing_historico, public.marketing_anexos, public.marketing_solicitacao_respostas,
--     public.marketing_solicitacoes, public.marketing_orcamentos, public.marketing_investimentos,
--     public.marketing_campanhas, public.marketing_canais, public.marketing_config cascade;
--   drop function if exists public.marketing_auditar(), public.marketing_auditar_config(), public.marketing_set_updated_at();
--   delete from storage.buckets where id = 'marketing-anexos';  -- (esvazie o bucket antes)
