-- Kanban ao vivo: o banco avisa o quadro de quem está olhando quando alguém mexe num cartão.
-- Só adiciona a tabela à publicação do Realtime (as regras de acesso/RLS continuam valendo: só a equipe ativa recebe).
-- Para desfazer: alter publication supabase_realtime drop table public.kanban_tasks;
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'kanban_tasks'
  ) then
    alter publication supabase_realtime add table public.kanban_tasks;
  end if;
end $$;
