-- Cartão movido de lista dentro do PEDV: guarda a lista em que ele continua no Trello, para a sincronização
-- não desfazer a mudança. Vazia (null) para todos os demais cartões. Só acrescenta uma coluna.
alter table public.kanban_tasks add column if not exists trello_lista_vista text;

-- Para desfazer: alter table public.kanban_tasks drop column trello_lista_vista;
