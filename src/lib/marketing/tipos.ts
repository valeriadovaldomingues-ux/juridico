// Marketing — tipos das linhas lidas do banco (espelham supabase/marketing_fase1_migration.sql).

export type Canal = {
  id: string; nome: string; tipo: string; paga: boolean; situacao: string
  responsavel_id: string | null; fonte_informacoes: string | null; observacoes: string | null
  updated_at: string; atualizado_por: string | null
}

export type Campanha = {
  id: string; canal_id: string; nome: string; objetivo: string | null; servico_juridico: string | null
  publico_alvo: string | null; regiao: string | null; responsavel_id: string | null; agencia_prestador: string | null
  data_inicio: string | null; data_prevista_fim: string | null
  orcamento_diario: number | null; orcamento_total: number | null; status: string
  impressoes: number | null; alcance: number | null; cliques: number | null
  leads: number | null; leads_qualificados: number | null; reunioes: number | null
  propostas: number | null; contratos: number | null; receita_gerada: number | null
  nao_aplicavel: string[]; metricas_fonte: string | null
  metricas_atualizadas_em: string | null; metricas_atualizadas_por: string | null
  criativos: string | null; link_plataforma: string | null; observacoes: string | null
  /** Checklist de conformidade conferido por uma pessoa (ver conformidade.ts). */
  conformidade?: unknown
  updated_at: string
}

export type Investimento = {
  id: string; campanha_id: string | null; canal_id: string; data: string; valor: number
  descricao: string | null; fonte: string; situacao: string
  validado_por: string | null; validado_em: string | null; estorno_motivo: string | null
  criado_por: string | null; created_at: string
}

export type Orcamento = {
  id: string; mes: string; canal_id: string | null; valor_aprovado: number
  justificativa: string | null; aprovado_por: string; aprovado_em: string
}

export type Solicitacao = {
  id: string; autor_id: string; destinatario_id: string | null; assunto: string; descricao: string | null
  prazo: string | null; prioridade: string; status: string; visualizada_em: string | null; created_at: string
}

export type Resposta = { id: string; solicitacao_id: string; autor_id: string; texto: string; created_at: string }

export type Historico = {
  id: number; tabela: string; registro_id: string | null; acao: string
  alteracoes: Record<string, unknown>; usuario_id: string | null; em: string
}

export type ConfigMarketing = { chave: string; valor: number; descricao: string | null }

export type PerfilMarketing = { id: string; nome: string }
