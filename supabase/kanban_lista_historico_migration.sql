-- Histórico de movimentação dos cartões do Kanban entre colunas (e arquivamento), com data e hora.
-- Serve à rotina da PLANILHA SEMANAL para responder, com exatidão, "este processo passou pela PLANILHA DIÁRIA?".
-- O registro começa quando esta migração é aplicada (linha 'inicio'); antes disso só há aproximação.
-- Só o servidor lê (RLS ligada, sem policy). O gatilho é SECURITY DEFINER para gravar mesmo quando quem move o cartão é um usuário.

CREATE TABLE IF NOT EXISTS public.kanban_lista_historico (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tipo        text        NOT NULL DEFAULT 'estado' CHECK (tipo IN ('estado', 'inicio')),
  task_id     uuid REFERENCES public.kanban_tasks(id) ON DELETE CASCADE,
  cnj_digitos text,                      -- 20 dígitos, tirado do título (ou do número do processo) do cartão
  lista_id    text,
  lista_nome  text,
  arquivado   boolean     NOT NULL DEFAULT false,
  em          timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_kanban_lista_historico_cnj  ON public.kanban_lista_historico (cnj_digitos, em);
CREATE INDEX IF NOT EXISTS idx_kanban_lista_historico_task ON public.kanban_lista_historico (task_id, em);
ALTER TABLE public.kanban_lista_historico ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.kanban_registrar_estado_lista() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  achado text;
  dig    text;
BEGIN
  IF TG_OP = 'UPDATE'
     AND NEW.trello_list_id IS NOT DISTINCT FROM OLD.trello_list_id
     AND NEW.arquivado IS NOT DISTINCT FROM OLD.arquivado THEN
    RETURN NEW;
  END IF;
  achado := substring(coalesce(NEW.titulo, '') from '(\d{7}[-.]\d{2}\.\d{4}\.\d\.\d{2}\.\d{4})');
  dig := regexp_replace(coalesce(achado, NEW.numero_processo, ''), '\D', '', 'g');
  IF length(dig) <> 20 THEN dig := NULL; END IF;
  INSERT INTO public.kanban_lista_historico (task_id, cnj_digitos, lista_id, lista_nome, arquivado)
  VALUES (NEW.id, dig, NEW.trello_list_id, NEW.trello_list_nome, coalesce(NEW.arquivado, false));
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_kanban_registrar_estado_lista ON public.kanban_tasks;
CREATE TRIGGER trg_kanban_registrar_estado_lista
  AFTER INSERT OR UPDATE OF trello_list_id, arquivado ON public.kanban_tasks
  FOR EACH ROW EXECUTE FUNCTION public.kanban_registrar_estado_lista();

-- Marca o dia em que o registro começou (a rotina só afirma "não passou pela diária" para semanas inteiras depois disto).
INSERT INTO public.kanban_lista_historico (tipo) SELECT 'inicio' WHERE NOT EXISTS (SELECT 1 FROM public.kanban_lista_historico WHERE tipo = 'inicio');
