export type CobrancaStatus =
  | 'rascunho'
  | 'pendente'
  | 'processando'
  | 'emitida'
  | 'erro_emissao'
  | 'vencida'
  | 'paga'
  | 'cancelada'

export interface Cobranca {
  id: string
  cliente_id: string
  contrato_id: string | null
  processo_id: string | null
  valor: number
  data_vencimento: string
  descricao: string
  parcela_numero: number
  parcela_total: number
  status: CobrancaStatus
  inter_status: string | null
  inter_cobranca_id: string | null
  nosso_numero: string | null
  linha_digitavel: string | null
  codigo_barras: string | null
  pix_qrcode: string | null
  pix_copia_cola: string | null
  boleto_pdf_url: string | null
  data_pagamento: string | null
  valor_pago: number | null
  /** 'PIX', 'BOLETO' ou 'MARCADO_NO_INTER' (baixa manual feita dentro do Inter), como o banco informou. */
  forma_pagamento?: string | null
  /** Pagou menos que o boleto: continua em aberto pelo restante. */
  pagamento_parcial?: boolean
  /** O sistema não consegue afirmar sozinho (sem valor/data do banco, baixa manual no Inter): um sócio confere. */
  pagamento_a_conferir?: boolean
  ultima_consulta_inter_em?: string | null
  ultima_falha_inter?: string | null
  ultima_falha_inter_em?: string | null
  payload_criacao: unknown | null
  payload_ultimo_status: unknown | null
  erro_emissao: string | null
  idempotency_key: string
  created_by: string | null
  created_at: string
  updated_at: string
  // Advocacia de partido vs. ação isolada (ver src/lib/documentos/schema.ts
  // pro mesmo conceito no gerador de documentos, aqui é só pra Cobranças).
  tipo_caso: 'isolado' | 'partido' | null
  percentual_exito: string | null
  cliente?: {
    id: string
    nome: string
    cpf_cnpj?: string | null
    email?: string | null
    tipo_pessoa?: string | null
    cep?: string | null
    endereco?: string | null
    numero?: string | null
    complemento?: string | null
    bairro?: string | null
    cidade?: string | null
    uf?: string | null
  } | null
  processo?: { id: string; numero_processo: string | null; titulo: string | null } | null
}

export type CobrancaInsertRow = Omit<Cobranca, 'id' | 'created_at' | 'updated_at' | 'cliente' | 'processo'>
export type CobrancaUpdateRow = Partial<CobrancaInsertRow>

export interface CobrancaDuplicateKey {
  cliente_id: string
  processo_id: string | null
  valor: number
  data_vencimento: string
  parcela_numero: number
  parcela_total: number
}

export interface CobrancaInput {
  cliente_id: string
  processo_id?: string | null
  contrato_id?: string | null
  valor: number
  data_vencimento: string
  descricao: string
  parcela_numero?: number
  parcela_total?: number
}
