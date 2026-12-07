-- Fecha o acesso sem login e restringe o acesso logado à equipe ATIVA (07/12/2026).
-- Tabela NOVA em public precisa receber a política somente_equipe_ativa (bloco 6) e nunca uma política para `public`.

-- 1. Conta inativa deixa de ter papel
create or replace function public.current_user_role()
returns text language sql stable security definer set search_path to 'public' as $$
  select role from public.profiles where id = auth.uid() and ativo limit 1;
$$;

create or replace function public.eh_equipe_ativa()
returns boolean language sql stable security definer set search_path to 'public' as $$
  select coalesce(public.current_user_role() in ('socio','gerente','advogado','estagiario','administrativo','comercial'), false);
$$;

revoke execute on function public.current_user_role() from public, anon;
revoke execute on function public.eh_equipe_ativa()   from public, anon;
grant  execute on function public.current_user_role() to authenticated, service_role;
grant  execute on function public.eh_equipe_ativa()   to authenticated, service_role;

-- 2. Conta nova nasce inativa (a tela Usuários ativa ao criar)
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  insert into public.profiles (id, nome, email, ativo)
  values (new.id, coalesce(new.raw_user_meta_data->>'nome', split_part(new.email, '@', 1)), new.email, false);
  return new;
end;
$$;

-- 3. Integração com o Trello: nada sem login; chave, membros e registros só para gerente/sócio
revoke all on public.trello_integrations, public.trello_list_mappings, public.trello_member_mappings, public.trello_sync_logs from anon;

drop policy if exists "allow all" on public.trello_integrations;
drop policy if exists "allow all" on public.trello_list_mappings;
drop policy if exists "allow all" on public.trello_member_mappings;
drop policy if exists "allow all" on public.trello_sync_logs;

create policy trello_integrations_gestao on public.trello_integrations for all to authenticated
  using (public.current_user_role() in ('gerente','socio')) with check (public.current_user_role() in ('gerente','socio'));
create policy trello_member_mappings_gestao on public.trello_member_mappings for all to authenticated
  using (public.current_user_role() in ('gerente','socio')) with check (public.current_user_role() in ('gerente','socio'));
create policy trello_sync_logs_gestao on public.trello_sync_logs for all to authenticated
  using (public.current_user_role() in ('gerente','socio')) with check (public.current_user_role() in ('gerente','socio'));
create policy trello_list_mappings_gestao on public.trello_list_mappings for all to authenticated
  using (public.current_user_role() in ('gerente','socio')) with check (public.current_user_role() in ('gerente','socio'));
create policy trello_list_mappings_equipe_le on public.trello_list_mappings for select to authenticated
  using (public.eh_equipe_ativa()); -- o Kanban lê os nomes das colunas

-- 4. Visão de publicações: respeita a RLS de quem consulta
alter view public.publicacoes_view set (security_invoker = true);
revoke all on public.publicacoes_view from public, anon;
revoke insert, update, delete, truncate, references, trigger on public.publicacoes_view from authenticated;

-- 5. Funções: produtividade só para sócio; nenhuma chamável sem login
create or replace function public.get_produtividade_colaboradores(p_inicio timestamptz, p_fim timestamptz)
returns table(profile_id uuid, nome text, role text, total bigint, no_prazo bigint, adiantado bigint, atrasado bigint, sem_prazo bigint)
language sql stable security definer set search_path to 'public' as $$
  select p.id, p.nome, p.role::text,
         count(*),
         count(*) filter (where kt.data is not null and kt.concluido_em::date <= kt.data::date),
         count(*) filter (where kt.data is not null and kt.concluido_em::date <  kt.data::date),
         count(*) filter (where kt.data is not null and kt.concluido_em::date >  kt.data::date),
         count(*) filter (where kt.data is null)
  from public.profiles p
  join public.kanban_tasks kt
    on kt.responsavel_id = p.id and kt.status = 'concluido' and kt.concluido_em is not null
   and kt.concluido_em >= p_inicio and kt.concluido_em < p_fim
  where p.ativo and public.current_user_role() = 'socio'
  group by p.id, p.nome, p.role
  order by 4 desc;
$$;
revoke execute on function public.get_produtividade_colaboradores(timestamptz, timestamptz) from public, anon;
grant  execute on function public.get_produtividade_colaboradores(timestamptz, timestamptz) to authenticated, service_role;
revoke execute on function public.rls_auto_enable() from public, anon, authenticated;

-- 6. Trava geral: além das políticas de cada tabela, quem está logado precisa ser da equipe ativa.
--    profiles fica de fora (a pessoa precisa ler o próprio cadastro para o sistema avisar que está inativo).
do $$
declare t record;
begin
  for t in select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'public' and c.relkind in ('r','p') and c.relrowsecurity and c.relname <> 'profiles'
  loop
    execute format('drop policy if exists somente_equipe_ativa on public.%I', t.relname);
    execute format('create policy somente_equipe_ativa on public.%I as restrictive for all to authenticated using ((select public.eh_equipe_ativa())) with check ((select public.eh_equipe_ativa()))', t.relname);
  end loop;
end $$;
