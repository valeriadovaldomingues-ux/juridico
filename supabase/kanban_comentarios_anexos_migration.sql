-- Comentários e anexos nos cartões do Kanban (07/12/2026). Só acrescenta; não altera dados existentes.
-- Equipe ativa lê; gravação apenas pelo servidor (service role).

create table if not exists public.kanban_comentarios (
  id          uuid primary key default gen_random_uuid(),
  task_id     uuid not null references public.kanban_tasks(id) on delete cascade,
  autor_id    uuid references public.profiles(id) on delete set null,
  autor_nome  text not null,
  texto       text not null,
  origem      text not null default 'pedv' check (origem in ('pedv','trello')),
  origem_id   text unique,
  criado_em   timestamptz not null default now()
);
create index if not exists kanban_comentarios_task on public.kanban_comentarios (task_id, criado_em);

create table if not exists public.kanban_anexos (
  id          uuid primary key default gen_random_uuid(),
  task_id     uuid not null references public.kanban_tasks(id) on delete cascade,
  autor_id    uuid references public.profiles(id) on delete set null,
  autor_nome  text not null,
  nome        text not null,
  caminho     text,
  url         text,
  tipo_mime   text,
  tamanho     bigint,
  copiar      boolean not null default false,  -- arquivo do Trello ainda a copiar
  falha       text,
  pronto      boolean not null default true,   -- false enquanto o envio não é confirmado
  origem      text not null default 'pedv' check (origem in ('pedv','trello')),
  origem_id   text unique,
  criado_em   timestamptz not null default now(),
  check (caminho is not null or url is not null)
);
create index if not exists kanban_anexos_task on public.kanban_anexos (task_id, criado_em);

alter table public.kanban_comentarios enable row level security;
alter table public.kanban_anexos      enable row level security;
revoke all on public.kanban_comentarios, public.kanban_anexos from anon;
revoke insert, update, delete, truncate on public.kanban_comentarios, public.kanban_anexos from authenticated;

drop policy if exists equipe_le on public.kanban_comentarios;
drop policy if exists equipe_le on public.kanban_anexos;
create policy equipe_le on public.kanban_comentarios for select to authenticated using (true);
create policy equipe_le on public.kanban_anexos      for select to authenticated using (true);
drop policy if exists somente_equipe_ativa on public.kanban_comentarios;
drop policy if exists somente_equipe_ativa on public.kanban_anexos;
create policy somente_equipe_ativa on public.kanban_comentarios as restrictive for all to authenticated
  using ((select public.eh_equipe_ativa())) with check ((select public.eh_equipe_ativa()));
create policy somente_equipe_ativa on public.kanban_anexos as restrictive for all to authenticated
  using ((select public.eh_equipe_ativa())) with check ((select public.eh_equipe_ativa()));

insert into storage.buckets (id, name, public, file_size_limit)
values ('kanban-anexos', 'kanban-anexos', false, 52428800)
on conflict (id) do nothing;
