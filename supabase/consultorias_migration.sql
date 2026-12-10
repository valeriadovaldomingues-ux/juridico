-- Consultorias (10/12/2026): o pedido, os e-mails recebidos, as respostas dadas e os arquivos, por consultoria e por cliente.
-- Só acrescenta; não altera dados existentes. Consultoria NÃO é processo: o tempo continua em Agenda/Horas.
-- Equipe ativa lê; gravação apenas pelo servidor (service role). Segue o desenho dos comentários e anexos do Kanban.

create table if not exists public.consultorias (
  id             uuid primary key default gen_random_uuid(),
  titulo         text not null check (char_length(titulo) between 1 and 160),
  cliente_id     uuid references public.clientes(id) on delete set null,
  area           text check (area is null or char_length(area) <= 60),
  descricao      text check (descricao is null or char_length(descricao) <= 5000),
  status         text not null default 'em_andamento' check (status in ('em_andamento','aguardando_cliente','concluida','arquivada')),
  responsavel_id uuid references public.profiles(id) on delete set null,
  data_pedido    date not null default current_date,
  concluida_em   timestamptz,
  criado_por     uuid references public.profiles(id) on delete set null,
  criado_em      timestamptz not null default now(),
  atualizado_em  timestamptz not null default now()
);
create index if not exists consultorias_cliente   on public.consultorias (cliente_id);
create index if not exists consultorias_atividade on public.consultorias (atualizado_em desc);

create table if not exists public.consultoria_registros (
  id             uuid primary key default gen_random_uuid(),
  consultoria_id uuid not null references public.consultorias(id) on delete cascade,
  tipo           text not null check (tipo in ('email_recebido','resposta_enviada','nota')),
  assunto        text check (assunto is null or char_length(assunto) <= 200),
  texto          text not null check (char_length(texto) between 1 and 60000),
  data_ref       date not null default current_date,
  autor_id       uuid references public.profiles(id) on delete set null,
  autor_nome     text not null,
  criado_em      timestamptz not null default now()
);
create index if not exists consultoria_registros_consultoria on public.consultoria_registros (consultoria_id, data_ref desc);

create table if not exists public.consultoria_anexos (
  id             uuid primary key default gen_random_uuid(),
  consultoria_id uuid not null references public.consultorias(id) on delete cascade,
  categoria      text not null default 'outro' check (categoria in ('email_recebido','resposta_enviada','outro')),
  nome           text not null,
  caminho        text not null,
  tipo_mime      text,
  tamanho        bigint,
  pronto         boolean not null default false,   -- false enquanto o envio não é confirmado
  autor_id       uuid references public.profiles(id) on delete set null,
  autor_nome     text not null,
  criado_em      timestamptz not null default now()
);
create index if not exists consultoria_anexos_consultoria on public.consultoria_anexos (consultoria_id, criado_em);

alter table public.consultorias          enable row level security;
alter table public.consultoria_registros enable row level security;
alter table public.consultoria_anexos    enable row level security;
revoke all on public.consultorias, public.consultoria_registros, public.consultoria_anexos from anon;
revoke insert, update, delete, truncate on public.consultorias, public.consultoria_registros, public.consultoria_anexos from authenticated;

drop policy if exists equipe_le on public.consultorias;
drop policy if exists equipe_le on public.consultoria_registros;
drop policy if exists equipe_le on public.consultoria_anexos;
create policy equipe_le on public.consultorias          for select to authenticated using (true);
create policy equipe_le on public.consultoria_registros for select to authenticated using (true);
create policy equipe_le on public.consultoria_anexos    for select to authenticated using (true);

drop policy if exists somente_equipe_ativa on public.consultorias;
drop policy if exists somente_equipe_ativa on public.consultoria_registros;
drop policy if exists somente_equipe_ativa on public.consultoria_anexos;
create policy somente_equipe_ativa on public.consultorias          as restrictive for all to authenticated
  using ((select public.eh_equipe_ativa())) with check ((select public.eh_equipe_ativa()));
create policy somente_equipe_ativa on public.consultoria_registros as restrictive for all to authenticated
  using ((select public.eh_equipe_ativa())) with check ((select public.eh_equipe_ativa()));
create policy somente_equipe_ativa on public.consultoria_anexos    as restrictive for all to authenticated
  using ((select public.eh_equipe_ativa())) with check ((select public.eh_equipe_ativa()));

-- Arquivos privados (50 MB cada); só se abrem por endereço temporário gerado pelo servidor.
insert into storage.buckets (id, name, public, file_size_limit)
values ('consultorias-anexos', 'consultorias-anexos', false, 52428800)
on conflict (id) do nothing;

-- Desfazer (só se ninguém usar mais): drop table if exists public.consultoria_anexos, public.consultoria_registros, public.consultorias;
