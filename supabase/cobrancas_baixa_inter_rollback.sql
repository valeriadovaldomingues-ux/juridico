-- Desfaz supabase/cobrancas_baixa_inter_migration.sql.
-- ATENÇÃO: as receitas já geradas (origem 'boleto-inter') ficam; apague-as só com autorização expressa.
drop trigger if exists trg_cobrancas_gerar_receita on public.cobrancas;
drop function if exists public.cobranca_gerar_receita();
drop index if exists public.financeiro_lancamentos_cobranca_id_uk;
-- As colunas abaixo só podem ser removidas se nenhuma receita depender delas:
-- alter table public.financeiro_lancamentos drop column if exists cobranca_id;
-- alter table public.cobrancas
--   drop column if exists forma_pagamento, drop column if exists pagamento_parcial, drop column if exists pagamento_a_conferir,
--   drop column if exists ultima_consulta_inter_em, drop column if exists ultima_falha_inter, drop column if exists ultima_falha_inter_em;
