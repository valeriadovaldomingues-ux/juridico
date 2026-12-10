-- Etiquetas de cor nos cartões do Kanban (10/12/2026). Só acrescenta; não altera dados existentes.
-- A etiqueta é da equipe (todos veem as mesmas); cada cartão pode ter várias. A cor é uma chave da paleta do app
-- (verde, amarelo, laranja, ...), validada pelo servidor. Equipe ativa lê; gravação apenas pelo servidor (service role).

create table if not exists public.kanban_etiquetas (
  id         uuid primary key default gen_random_uuid(),
  nome       text not null default '' check (char_length(nome) <= 30),
  cor        text not null check (char_length(cor) between 1 and 20),
  criado_por uuid references public.profiles(id) on delete set null,
  criado_em  timestamptz not null default now()
);

create table if not exists public.kanban_cartao_etiquetas (
  task_id     uuid not null references public.kanban_tasks(id) on delete cascade,
  etiqueta_id uuid not null references public.kanban_etiquetas(id) on delete cascade,
  criado_em   timestamptz not null default now(),
  primary key (task_id, etiqueta_id)
);
create index if not exists kanban_cartao_etiquetas_etiqueta on public.kanban_cartao_etiquetas (etiqueta_id);

alter table public.kanban_etiquetas        enable row level security;
alter table public.kanban_cartao_etiquetas enable row level security;
revoke all on public.kanban_etiquetas, public.kanban_cartao_etiquetas from anon;
revoke insert, update, delete, truncate on public.kanban_etiquetas, public.kanban_cartao_etiquetas from authenticated;

drop policy if exists equipe_le on public.kanban_etiquetas;
drop policy if exists equipe_le on public.kanban_cartao_etiquetas;
create policy equipe_le on public.kanban_etiquetas        for select to authenticated using (true);
create policy equipe_le on public.kanban_cartao_etiquetas for select to authenticated using (true);
drop policy if exists somente_equipe_ativa on public.kanban_etiquetas;
drop policy if exists somente_equipe_ativa on public.kanban_cartao_etiquetas;
create policy somente_equipe_ativa on public.kanban_etiquetas        as restrictive for all to authenticated
  using ((select public.eh_equipe_ativa())) with check ((select public.eh_equipe_ativa()));
create policy somente_equipe_ativa on public.kanban_cartao_etiquetas as restrictive for all to authenticated
  using ((select public.eh_equipe_ativa())) with check ((select public.eh_equipe_ativa()));

-- Desfazer (só se ninguém usar mais): drop table if exists public.kanban_cartao_etiquetas, public.kanban_etiquetas;
