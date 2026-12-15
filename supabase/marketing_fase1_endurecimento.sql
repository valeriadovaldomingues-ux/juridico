-- ═════════════════════════════════════════════════════════════════════════════
-- Marketing — REFORÇO DE INTEGRIDADE da Fase 1 (resposta à revisão de segurança)
--
-- ⚠️  SÓ APLICAR COM AUTORIZAÇÃO EXPRESSA DA VALÉRIA.
--
-- Problema: as APIs preenchem criado_por/aprovado_por/autor_id no servidor, mas um
-- sócio que chamasse a API de dados do Supabase direto, com o próprio login, poderia
-- (a) gravar OUTRA pessoa como autora/aprovadora e
-- (b) alterar valor, data ou campanha de um investimento já lançado, ou voltar um
--     estorno ao estado anterior — enfraquecendo o histórico de "quem fez o quê".
--
-- Solução (no banco, não depende do app):
--   1. BEFORE INSERT: o autor/aprovador/remetente é SEMPRE o usuário logado.
--   2. BEFORE UPDATE: o autor original nunca muda.
--   3. Investimento: valor/data/canal/campanha/descrição/fonte são imutáveis depois de
--      lançados. Transições permitidas: informado→validado, informado→estornado,
--      validado→estornado. "estornado" é definitivo. Quem valida/estorna e quando é
--      carimbado pelo banco (validado_por = auth.uid(), validado_em = now()).
--
-- Execuções sem usuário (auth.uid() nulo: manutenção pelo painel do Supabase) mantêm o
-- valor informado, para não impedir correções administrativas.
-- Aditivo: só cria funções/triggers sobre tabelas marketing_*; não altera dados.
-- ═════════════════════════════════════════════════════════════════════════════

create or replace function public.marketing_forcar_autor()
returns trigger language plpgsql set search_path = public as $$
declare
  uid uuid := auth.uid();
  coluna text := tg_argv[0];
begin
  if tg_op = 'INSERT' then
    if uid is not null then
      new := jsonb_populate_record(new, jsonb_build_object(coluna, uid));
    end if;
  elsif uid is not null then
    -- no UPDATE o autor original nunca muda
    new := jsonb_populate_record(new, jsonb_build_object(coluna, to_jsonb(old) -> coluna));
  end if;
  return new;
end; $$;
revoke all on function public.marketing_forcar_autor() from public, anon, authenticated;

do $$
declare par text[]; t text; c text;
begin
  foreach par slice 1 in array array[
    ['marketing_canais','criado_por'], ['marketing_campanhas','criado_por'],
    ['marketing_investimentos','criado_por'], ['marketing_orcamentos','aprovado_por'],
    ['marketing_solicitacoes','autor_id'], ['marketing_solicitacao_respostas','autor_id'],
    ['marketing_anexos','enviado_por']
  ] loop
    t := par[1]; c := par[2];
    execute format('drop trigger if exists trg_%s_autor on public.%s', t, t);
    execute format('create trigger trg_%s_autor before insert or update on public.%s for each row execute function public.marketing_forcar_autor(%L)', t, t, c);
  end loop;
end $$;

-- Investimento: lançamento imutável; só a situação evolui.
create or replace function public.marketing_investimento_regras()
returns trigger language plpgsql set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if tg_op = 'INSERT' then
    -- um lançamento nasce sempre "informado", sem validação nem estorno carimbados
    new.situacao := 'informado';
    new.validado_por := null; new.validado_em := null; new.estorno_motivo := null;
    return new;
  end if;

  if new.valor is distinct from old.valor or new.data is distinct from old.data
     or new.canal_id is distinct from old.canal_id or new.campanha_id is distinct from old.campanha_id
     or new.descricao is distinct from old.descricao or new.fonte is distinct from old.fonte then
    raise exception 'lançamento de investimento não pode ser alterado; estorne e lance de novo' using errcode = '42501';
  end if;

  if old.situacao = 'estornado' and new.situacao is distinct from old.situacao then
    raise exception 'lançamento estornado é definitivo' using errcode = '42501';
  end if;
  if old.situacao = 'validado' and new.situacao = 'informado' then
    raise exception 'lançamento validado não volta para informado' using errcode = '42501';
  end if;

  if new.situacao = 'validado' and old.situacao = 'informado' then
    new.validado_por := coalesce(uid, new.validado_por);
    new.validado_em  := now();
  elsif new.situacao = 'estornado' and old.situacao <> 'estornado' then
    new.validado_por := coalesce(uid, new.validado_por);   -- quem estornou
    new.validado_em  := now();                              -- quando estornou
  else
    -- sem mudança de situação: carimbos e motivo ficam como estavam
    new.validado_por := old.validado_por; new.validado_em := old.validado_em;
    new.estorno_motivo := old.estorno_motivo;
  end if;
  return new;
end; $$;
revoke all on function public.marketing_investimento_regras() from public, anon, authenticated;

drop trigger if exists trg_marketing_investimentos_regras on public.marketing_investimentos;
create trigger trg_marketing_investimentos_regras before insert or update on public.marketing_investimentos
  for each row execute function public.marketing_investimento_regras();

-- Desfazer:
--   drop trigger if exists trg_marketing_investimentos_regras on public.marketing_investimentos;
--   drop function if exists public.marketing_investimento_regras();
--   (e para cada tabela: drop trigger if exists trg_<tabela>_autor on public.<tabela>;)
--   drop function if exists public.marketing_forcar_autor();
