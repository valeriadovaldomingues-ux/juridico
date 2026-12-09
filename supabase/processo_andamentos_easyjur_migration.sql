-- Importação dos andamentos do EasyJur (pedido da Valéria, 09/12/2026).  NÃO APLICADA: aguarda autorização expressa.
-- Só ADICIONA: nenhuma linha existente é alterada ou apagada. Reversão em processo_andamentos_easyjur_rollback.sql.

-- 1. BACKUP datado da tabela inteira (sem políticas = só o servidor com chave de serviço lê).
create table if not exists public.processo_andamentos_backup_20261209 as table public.processo_andamentos;
alter table public.processo_andamentos_backup_20261209 enable row level security;
revoke all on public.processo_andamentos_backup_20261209 from anon, authenticated;

-- 2. Colunas novas (todas opcionais; as linhas antigas ficam com NULL).
alter table public.processo_andamentos
  add column if not exists easyjur_id text,
  add column if not exists easyjur_status_leitura text,
  add column if not exists easyjur_lido_em date,
  add column if not exists easyjur_responsavel text,
  add column if not exists lote_importacao text;

alter table public.processo_andamentos drop constraint if exists processo_andamentos_easyjur_status_check;
alter table public.processo_andamentos add constraint processo_andamentos_easyjur_status_check
  check (easyjur_status_leitura is null or easyjur_status_leitura in ('LIDO', 'PENDENTE'));

-- O ID do EasyJur é único: é ele que torna a importação idempotente (rodar de novo não duplica).
create unique index if not exists processo_andamentos_easyjur_id_uidx
  on public.processo_andamentos (easyjur_id) where easyjur_id is not null;
create index if not exists processo_andamentos_lote_idx
  on public.processo_andamentos (lote_importacao) where lote_importacao is not null;

-- 3. Fila de revisão: o que não pode entrar sozinho (dúvida, sem processo, processo repetido). Só sócio lê e resolve.
create table if not exists public.easyjur_andamentos_revisao (
  id uuid primary key default gen_random_uuid(),
  easyjur_id text not null unique,
  categoria text not null check (categoria in ('duvidosa', 'sem_vinculo')),
  motivo text not null,
  numero_processo text,
  processo_id uuid references public.processos(id) on delete set null,
  andamento_parecido_id uuid references public.processo_andamentos(id) on delete set null,
  linha jsonb not null,            -- a linha original inteira do arquivo
  lote_importacao text not null,
  resolvido boolean not null default false,
  resolvido_por uuid references public.profiles(id) on delete set null,
  resolvido_em timestamptz,
  created_at timestamptz not null default now()
);
alter table public.easyjur_andamentos_revisao enable row level security;
revoke all on public.easyjur_andamentos_revisao from anon;
grant select, insert, update on public.easyjur_andamentos_revisao to authenticated;
create policy easyjur_revisao_socio on public.easyjur_andamentos_revisao
  for all to authenticated using (public.current_user_role() = 'socio') with check (public.current_user_role() = 'socio');
create policy somente_equipe_ativa on public.easyjur_andamentos_revisao
  as restrictive for all to authenticated using ((select public.eh_equipe_ativa())) with check ((select public.eh_equipe_ativa()));

-- 4. Gravação em lote, idempotente. Só sócio. Recebe linhas já classificadas pelo sistema:
--    novos:   [{processo_id, data (AAAA-MM-DD), titulo, descricao, easyjur_id, status_leitura, lido_em, responsavel}]
--    revisao: [{easyjur_id, categoria, motivo, numero_processo, processo_id, andamento_parecido_id, linha}]
--    Nunca atualiza nem apaga: ON CONFLICT DO NOTHING pelo ID do EasyJur.
create or replace function public.importar_andamentos_easyjur(p_lote text, p_novos jsonb, p_revisao jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  n_novos integer := 0;
  n_revisao integer := 0;
begin
  if coalesce(public.current_user_role(), '') <> 'socio' then
    raise exception 'Somente sócio pode importar andamentos.' using errcode = '42501';
  end if;

  insert into processo_andamentos
    (processo_id, data_andamento, tipo, titulo, descricao, origem, criado_por,
     easyjur_id, easyjur_status_leitura, easyjur_lido_em, easyjur_responsavel, lote_importacao)
  select (e->>'processo_id')::uuid,
         ((e->>'data') || 'T00:00:00+00')::timestamptz,
         'outro',
         e->>'titulo',
         nullif(e->>'descricao', ''),
         'importacao',
         auth.uid(),
         e->>'easyjur_id',
         nullif(e->>'status_leitura', ''),
         nullif(e->>'lido_em', '')::date,
         nullif(e->>'responsavel', ''),
         p_lote
  from jsonb_array_elements(coalesce(p_novos, '[]'::jsonb)) e
  on conflict (easyjur_id) where easyjur_id is not null do nothing;
  get diagnostics n_novos = row_count;

  insert into easyjur_andamentos_revisao
    (easyjur_id, categoria, motivo, numero_processo, processo_id, andamento_parecido_id, linha, lote_importacao)
  select e->>'easyjur_id', e->>'categoria', e->>'motivo', e->>'numero_processo',
         nullif(e->>'processo_id', '')::uuid, nullif(e->>'andamento_parecido_id', '')::uuid, e->'linha', p_lote
  from jsonb_array_elements(coalesce(p_revisao, '[]'::jsonb)) e
  on conflict (easyjur_id) do nothing;
  get diagnostics n_revisao = row_count;

  return jsonb_build_object('inseridos', n_novos, 'revisao', n_revisao);
end;
$$;

revoke all on function public.importar_andamentos_easyjur(text, jsonb, jsonb) from public, anon;
grant execute on function public.importar_andamentos_easyjur(text, jsonb, jsonb) to authenticated;
