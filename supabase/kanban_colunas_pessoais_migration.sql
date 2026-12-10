-- Nome das colunas do "Meu quadro" escolhido por cada pessoa (10/12/2026). Só acrescenta; não altera dados existentes.
-- Cada linha: o nome que UMA pessoa deu a UMA das 4 colunas (a_fazer, fazendo, com_pendencia, concluido).
-- Sem linha = nome original. Leitura e gravação só pelo servidor (service role), sempre filtrando pela pessoa logada.

create table if not exists public.kanban_colunas_pessoais (
  usuario_id    uuid not null references public.profiles(id) on delete cascade,
  status        text not null check (status in ('a_fazer', 'fazendo', 'com_pendencia', 'concluido')),
  nome          text not null check (char_length(nome) between 1 and 40),
  atualizado_em timestamptz not null default now(),
  primary key (usuario_id, status)
);

alter table public.kanban_colunas_pessoais enable row level security;
revoke all on public.kanban_colunas_pessoais from anon, authenticated;

drop policy if exists somente_equipe_ativa on public.kanban_colunas_pessoais;
create policy somente_equipe_ativa on public.kanban_colunas_pessoais as restrictive for all to authenticated
  using ((select public.eh_equipe_ativa())) with check ((select public.eh_equipe_ativa()));

-- Desfazer (só se ninguém usar mais): drop table if exists public.kanban_colunas_pessoais;
