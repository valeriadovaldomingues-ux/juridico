-- ═════════════════════════════════════════════════════════════════════════════
-- Marketing — Fase 2: autoria e revisão gravadas pelo banco (NÃO APLICADO ainda)
--
-- Motivo (revisão de segurança do PR #220): hoje criado_por/autor_id do funil e
-- revisado_por/revisado_em do checklist de conformidade são preenchidos pela API.
-- Quem chamasse o PostgREST direto, com o próprio login (só sócio ou comercial chegam
-- lá), poderia informar outro autor ou outra data. Aqui o banco passa a impor:
--   • autor da oportunidade e da interação = auth.uid() (reaproveita marketing_forcar_autor,
--     criada em marketing_fase1_endurecimento.sql);
--   • created_at da oportunidade/interação = now() na criação;
--   • revisado_por/revisado_em da conformidade = quem alterou e quando.
-- Sem usuário (auth.uid() nulo: manutenção pelo painel do Supabase) o valor informado é mantido.
--
-- Pré-requisito: marketing_fase1_endurecimento.sql e marketing_fase2_migration.sql aplicados.
-- Aditivo: só cria funções/triggers; não altera dados existentes.
-- Antes de aplicar em produção: rodar em Postgres descartável, como foi feito nas anteriores.
-- ═════════════════════════════════════════════════════════════════════════════

do $$
declare par text[]; t text; c text;
begin
  foreach par slice 1 in array array[
    ['marketing_oportunidades','criado_por'],
    ['marketing_oportunidade_interacoes','autor_id']
  ] loop
    t := par[1]; c := par[2];
    execute format('drop trigger if exists trg_%s_autor on public.%s', t, t);
    execute format('create trigger trg_%s_autor before insert or update on public.%s for each row execute function public.marketing_forcar_autor(%L)', t, t, c);
  end loop;
end $$;

-- created_at não pode ser falsificado na criação.
create or replace function public.marketing_forcar_created_at()
returns trigger language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' and auth.uid() is not null then
    new.created_at := now();
  elsif tg_op = 'UPDATE' and auth.uid() is not null then
    new.created_at := old.created_at;
  end if;
  return new;
end; $$;
revoke all on function public.marketing_forcar_created_at() from public, anon, authenticated;

drop trigger if exists trg_marketing_oportunidades_created_at on public.marketing_oportunidades;
create trigger trg_marketing_oportunidades_created_at before insert or update on public.marketing_oportunidades
  for each row execute function public.marketing_forcar_created_at();
drop trigger if exists trg_marketing_op_inter_created_at on public.marketing_oportunidade_interacoes;
create trigger trg_marketing_op_inter_created_at before insert or update on public.marketing_oportunidade_interacoes
  for each row execute function public.marketing_forcar_created_at();

-- Conformidade: quem revisou e quando vêm do banco.
create or replace function public.marketing_conformidade_revisor()
returns trigger language plpgsql set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is not null and new.conformidade is distinct from old.conformidade then
    new.conformidade := jsonb_set(
      jsonb_set(coalesce(new.conformidade, '{}'::jsonb), '{revisado_por}', to_jsonb(uid::text)),
      '{revisado_em}', to_jsonb(now()));
  end if;
  return new;
end; $$;
revoke all on function public.marketing_conformidade_revisor() from public, anon, authenticated;

drop trigger if exists trg_marketing_campanhas_conformidade on public.marketing_campanhas;
create trigger trg_marketing_campanhas_conformidade before update on public.marketing_campanhas
  for each row execute function public.marketing_conformidade_revisor();

-- Reversão:
--   drop trigger if exists trg_marketing_oportunidades_autor on public.marketing_oportunidades;
--   drop trigger if exists trg_marketing_oportunidade_interacoes_autor on public.marketing_oportunidade_interacoes;
--   drop trigger if exists trg_marketing_oportunidades_created_at on public.marketing_oportunidades;
--   drop trigger if exists trg_marketing_op_inter_created_at on public.marketing_oportunidade_interacoes;
--   drop trigger if exists trg_marketing_campanhas_conformidade on public.marketing_campanhas;
--   drop function if exists public.marketing_forcar_created_at(), public.marketing_conformidade_revisor();
