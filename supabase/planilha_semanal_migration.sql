-- Rotina semanal "Analisar tramitação" → PLANILHA SEMANAL: estado persistente da execução.
-- Só o servidor (service role) lê e grava: RLS ligada e nenhuma policy para usuários.

-- Uma linha por rodada (data da segunda-feira + modo). A simulação nunca escreve nos cartões; só aqui.
CREATE TABLE IF NOT EXISTS public.planilha_semanal_execucoes (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  data_lista    date        NOT NULL,
  modo          text        NOT NULL CHECK (modo IN ('simulacao', 'real')),
  status        text        NOT NULL DEFAULT 'consultando'
                CHECK (status IN ('consultando', 'registrando', 'concluida', 'bloqueada', 'erro')),
  destino       text        NOT NULL DEFAULT 'pedv' CHECK (destino IN ('pedv')),
  processos     jsonb       NOT NULL DEFAULT '[]'::jsonb,   -- CNJ únicos lidos das três listas da agenda
  janelas       jsonb       NOT NULL DEFAULT '{}'::jsonb,   -- consulta / semana anterior / criação / primeira rodada
  resultados    jsonb       NOT NULL DEFAULT '{}'::jsonb,   -- por CNJ: publicações, erro, tentativas
  resumo        jsonb,                                       -- contagens e (na simulação) os registros previstos
  erro          text,
  trava_ate     timestamptz,                                 -- impede duas invocações trabalhando na mesma rodada
  criada_em     timestamptz NOT NULL DEFAULT now(),
  atualizada_em timestamptz NOT NULL DEFAULT now(),
  concluida_em  timestamptz,
  UNIQUE (data_lista, modo)
);

-- Publicações já tratadas (dedup permanente por identificador da publicação, nunca pelo número do processo).
-- 'marco_inicial' = publicação anterior à implantação: conhecida, mas não gera registro.
CREATE TABLE IF NOT EXISTS public.planilha_semanal_publicacoes (
  publicacao_id text PRIMARY KEY,
  cnj           text        NOT NULL,
  data          date        NOT NULL,
  situacao      text        NOT NULL CHECK (situacao IN ('marco_inicial', 'tratada')),
  execucao_id   uuid REFERENCES public.planilha_semanal_execucoes(id) ON DELETE SET NULL,
  referencia    text,                                        -- id do cartão no Kanban
  criada_em     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_planilha_semanal_publicacoes_cnj ON public.planilha_semanal_publicacoes (cnj);

ALTER TABLE public.planilha_semanal_execucoes   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.planilha_semanal_publicacoes ENABLE ROW LEVEL SECURITY;
