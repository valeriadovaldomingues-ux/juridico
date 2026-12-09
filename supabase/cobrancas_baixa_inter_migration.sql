-- Baixa de boleto pelo Banco Inter + receita automática no Financeiro (09/12/2026).
-- Só ACRESCENTA colunas, um índice e uma regra automática (gatilho). Não altera nenhum dado existente.
-- Desfazer: supabase/cobrancas_baixa_inter_rollback.sql

-- 1) O que o banco informou sobre o pagamento e a última consulta ao Inter
alter table public.cobrancas
  add column if not exists forma_pagamento text,
  add column if not exists pagamento_parcial boolean not null default false,
  add column if not exists pagamento_a_conferir boolean not null default false,
  add column if not exists ultima_consulta_inter_em timestamptz,
  add column if not exists ultima_falha_inter text,
  add column if not exists ultima_falha_inter_em timestamptz;

-- 2) Cada boleto gera no máximo UMA receita no Financeiro
alter table public.financeiro_lancamentos
  add column if not exists cobranca_id uuid references public.cobrancas(id) on delete set null;

create unique index if not exists financeiro_lancamentos_cobranca_id_uk
  on public.financeiro_lancamentos (cobranca_id) where cobranca_id is not null;

-- 3) Quando o boleto vira "paga", nasce a receita (uma vez só, mesmo com aviso repetido ou consulta repetida):
--    - pagamento confirmado pelo banco com valor: receita PAGA, com o valor realmente recebido;
--    - pagamento sem valor informado ou baixa manual no Inter ("a conferir"): receita PENDENTE até um sócio conferir.
--    Quando a conferência é feita (pagamento_a_conferir passa a falso), a receita pendente vira paga.
create or replace function public.cobranca_gerar_receita()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_forma text;
  v_data date;
begin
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
$$;

revoke all on function public.cobranca_gerar_receita() from public, anon, authenticated;

drop trigger if exists trg_cobrancas_gerar_receita on public.cobrancas;
create trigger trg_cobrancas_gerar_receita
  after insert or update of status, pagamento_a_conferir, valor_pago, data_pagamento on public.cobrancas
  for each row execute function public.cobranca_gerar_receita();
