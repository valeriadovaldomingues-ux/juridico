-- Reversão da importação dos andamentos do EasyJur. Troque :lote pelo lote que quer desfazer (ex.: 'easyjur-2026-12-09').
-- Apaga SOMENTE as linhas criadas por aquele lote; nenhuma linha antiga é tocada.
delete from public.processo_andamentos where lote_importacao = :lote and origem = 'importacao';
delete from public.easyjur_andamentos_revisao where lote_importacao = :lote;

-- Para desfazer TUDO, inclusive a estrutura (só depois de apagar os lotes; o backup datado permanece):
-- drop function if exists public.importar_andamentos_easyjur(text, jsonb, jsonb);
-- drop table if exists public.easyjur_andamentos_revisao;
-- drop index if exists public.processo_andamentos_easyjur_id_uidx;
-- drop index if exists public.processo_andamentos_lote_idx;
-- alter table public.processo_andamentos drop column easyjur_id, drop column easyjur_status_leitura,
--   drop column easyjur_lido_em, drop column easyjur_responsavel, drop column lote_importacao;
-- Restaurar a tabela a partir do backup (caso extremo): conferir antes com
--   select count(*) from processo_andamentos_backup_20261209;
