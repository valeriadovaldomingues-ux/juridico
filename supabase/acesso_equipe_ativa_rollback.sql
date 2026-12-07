-- DESFAZ a acesso_equipe_ativa_migration.sql (volta ao estado de 07/12/2026, que era ABERTO sem login). Só em emergência.
-- Se o problema for uma tela específica, prefira remover apenas a trava daquela tabela:
--   drop policy somente_equipe_ativa on public.<tabela>;
do $$ declare t record; begin
  for t in select tablename from pg_policies where schemaname = 'public' and policyname = 'somente_equipe_ativa' loop
    execute format('drop policy somente_equipe_ativa on public.%I', t.tablename);
  end loop;
end $$;
create or replace function public.current_user_role()
returns text language sql stable security definer set search_path to 'public' as $$
  select role from public.profiles where id = auth.uid() limit 1;
$$;
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer as $$
begin
  insert into public.profiles (id, nome, email)
  values (new.id, coalesce(new.raw_user_meta_data->>'nome', split_part(new.email, '@', 1)), new.email);
  return new;
end;
$$;
-- Trello, visão e funções (reabre o acesso sem login):
-- drop policy trello_integrations_gestao on public.trello_integrations; (idem *_gestao e trello_list_mappings_equipe_le)
-- create policy "allow all" on public.<tabela trello> for all using (true) with check (true);
-- grant all on public.trello_integrations, public.trello_list_mappings, public.trello_member_mappings, public.trello_sync_logs to anon;
-- alter view public.publicacoes_view set (security_invoker = false); grant all on public.publicacoes_view to anon, authenticated;
-- grant execute on function public.get_produtividade_colaboradores(timestamptz, timestamptz) to public;
