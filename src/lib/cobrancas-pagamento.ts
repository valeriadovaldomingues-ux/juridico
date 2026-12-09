// Leitura e decisão de pagamento de boletos do Banco Inter (cobrança v3).
//
// Campos do callback/consulta conforme a documentação do Inter: situacao (A_RECEBER, ATRASADO, RECEBIDO,
// MARCADO_RECEBIDO, CANCELADO, EXPIRADO), dataHoraSituacao, valorTotalRecebido, origemRecebimento (BOLETO ou PIX).
// A resposta da consulta não tem layout confirmado por fonte oficial, então os campos são procurados
// com tolerância (no objeto ou dentro de "cobranca"/"pagamento"/"recebimento"). Nada é inventado: sem
// valor ou data informados pelo banco, o campo fica vazio e o pagamento fica marcado para conferência.

type Json = Record<string, unknown>

export type OrigemPagamento = 'BOLETO' | 'PIX' | null

export interface PagamentoInter {
  situacao: string
  valorRecebido: number | null
  dataHoraSituacao: string | null
  origem: OrigemPagamento
}

const ONDE_PROCURAR = ['cobranca', 'pagamento', 'recebimento', 'boleto', 'pix']

function candidatos(payload: Json): Json[] {
  const lista: Json[] = [payload]
  for (const chave of ONDE_PROCURAR) {
    const v = payload[chave]
    if (v && typeof v === 'object' && !Array.isArray(v)) lista.push(v as Json)
  }
  return lista
}

function primeiro(payload: Json, chaves: string[]): unknown {
  for (const objeto of candidatos(payload)) {
    for (const chave of chaves) {
      const v = objeto[chave]
      if (v !== undefined && v !== null && v !== '') return v
    }
  }
  return undefined
}

export function extrairPagamento(payload: Json): PagamentoInter {
  const situacao = primeiro(payload, ['situacao', 'status'])
  const bruto = primeiro(payload, ['valorTotalRecebido', 'valorPago', 'valor_pago'])
  const numero = typeof bruto === 'number' ? bruto : typeof bruto === 'string' ? Number(bruto.replace(',', '.')) : NaN
  const data = primeiro(payload, ['dataHoraSituacao', 'dataPagamento', 'data_pagamento'])
  const origem = String(primeiro(payload, ['origemRecebimento']) ?? '').toUpperCase()
  return {
    situacao: typeof situacao === 'string' ? situacao.toUpperCase() : '',
    valorRecebido: Number.isFinite(numero) ? numero : null,
    dataHoraSituacao: typeof data === 'string' ? data : null,
    origem: origem === 'BOLETO' || origem === 'PIX' ? origem : null,
  }
}

export type StatusDaSituacao = 'emitida' | 'vencida' | 'paga' | 'cancelada' | 'processando' | 'indefinida'

export function statusDaSituacaoInter(situacao: string): StatusDaSituacao {
  const s = (situacao ?? '').trim().toUpperCase()
  if (s === 'A_RECEBER') return 'emitida'
  if (s.includes('PROCESSAMENTO') || s === 'PROCESSANDO') return 'processando'
  if (s.includes('RECEBIDO') || s.includes('PAGO') || s.includes('PAGA') || s.includes('LIQUID')) return 'paga'
  if (s.includes('CANCEL') || s.includes('BAIXAD')) return 'cancelada'
  if (s.includes('ATRASAD') || s.includes('EXPIRAD') || s.includes('VENCID')) return 'vencida'
  return 'indefinida'
}

export interface BoletoParaBaixa {
  valor: number
  data_vencimento: string
  status: string
  data_pagamento: string | null
  valor_pago: number | null
}

export interface ResultadoBaixa {
  status: string
  valor_pago: number | null
  data_pagamento: string | null
  forma_pagamento: string | null
  pagamento_parcial: boolean
  /** Pagamento que o sistema não consegue afirmar sozinho (sem valor, parcial, baixa manual no banco, situação desconhecida). */
  pagamento_a_conferir: boolean
}

const hoje = () => new Date().toISOString().slice(0, 10)

/** Decide o que gravar no boleto a partir do que o banco informou. Função pura. */
export function avaliarBaixa(boleto: BoletoParaBaixa, pagamento: PagamentoInter, diaDeHoje: string = hoje()): ResultadoBaixa {
  const sem: ResultadoBaixa = {
    status: boleto.status, valor_pago: boleto.valor_pago, data_pagamento: boleto.data_pagamento,
    forma_pagamento: null, pagamento_parcial: false, pagamento_a_conferir: false,
  }
  // Paga é definitivo: uma consulta atrasada não desfaz pagamento já confirmado.
  if (boleto.status === 'paga') return { ...sem, pagamento_a_conferir: false }

  const alvo = statusDaSituacaoInter(pagamento.situacao)

  if (alvo === 'cancelada') return { ...sem, status: 'cancelada' }
  if (alvo === 'processando') return { ...sem, status: 'processando' }

  if (alvo === 'paga') {
    const manualNoInter = pagamento.situacao === 'MARCADO_RECEBIDO'
    const forma = manualNoInter ? 'MARCADO_NO_INTER' : pagamento.origem
    const recebido = pagamento.valorRecebido
    if (recebido !== null && recebido < boleto.valor - 0.005) {
      // Pagou menos que o boleto: continua em aberto (o restante), registrado como parcial.
      const aberto = boleto.data_vencimento < diaDeHoje ? 'vencida' : 'emitida'
      return { status: aberto, valor_pago: recebido, data_pagamento: pagamento.dataHoraSituacao, forma_pagamento: forma, pagamento_parcial: true, pagamento_a_conferir: true }
    }
    return {
      status: 'paga',
      valor_pago: recebido,
      data_pagamento: pagamento.dataHoraSituacao ?? boleto.data_pagamento,
      forma_pagamento: forma,
      pagamento_parcial: false,
      pagamento_a_conferir: recebido === null || manualNoInter,
    }
  }

  if (alvo === 'indefinida') return { ...sem, pagamento_a_conferir: true }

  // A_RECEBER / ATRASADO / EXPIRADO: ainda em aberto; vencimento passado vira vencida.
  const aberto = boleto.data_vencimento < diaDeHoje ? 'vencida' : (alvo === 'vencida' ? 'vencida' : 'emitida')
  return { ...sem, status: boleto.status === 'cancelada' ? 'cancelada' : aberto }
}
