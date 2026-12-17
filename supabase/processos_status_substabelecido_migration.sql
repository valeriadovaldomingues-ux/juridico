-- ═════════════════════════════════════════════════════════════════════════════
-- Processos: novo status "substabelecido" (pedido da Tuane, 17/12/2026)
--
-- Substabelecido = passado a outro advogado, sem reserva: o escritório não acompanha mais. Fica fora dos
-- relatórios e das listas de trabalho. A coluna data_substabelecimento guarda o dia em que isso aconteceu de fato.
-- Só amplia a lista de valores aceitos em processos.status e cria a coluna. Nenhum dado existente muda
-- (hoje: 3.840 ativos, 1.093 encerrados, 604 arquivados, 36 suspensos).
-- Roda em uma transação; a troca da constraint é instantânea e não bloqueia leituras por muito tempo.
-- ═════════════════════════════════════════════════════════════════════════════
begin;
alter table public.processos drop constraint if exists processos_status_check;
alter table public.processos add constraint processos_status_check
  check (status in ('ativo','suspenso','substabelecido','arquivado','encerrado'));
alter table public.processos add column if not exists data_substabelecimento date;
comment on column public.processos.data_substabelecimento is 'Dia em que o processo foi efetivamente passado a outro advogado (status substabelecido).';
-- (Quem exige a data e a apaga ao mudar o status é o sistema — formulário e conector —, não o banco.)
commit;

-- Reversão (só funciona se nenhum processo estiver substabelecido; antes, trocar o status deles):
--   begin;
--   alter table public.processos drop constraint processos_status_check;
--   alter table public.processos add constraint processos_status_check
--     check (status in ('ativo','suspenso','arquivado','encerrado'));
--   alter table public.processos drop column if exists data_substabelecimento;
--   commit;
