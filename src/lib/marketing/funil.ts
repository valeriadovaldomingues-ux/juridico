import type { Indicador } from './indicadores'
import { somar } from './painel'
import { ehUUID, type Resultado } from './validacao'

// ─────────────────────────────────────────────────────────────────────────────
// Marketing & Inteligência Comercial — funil comercial (Fase 2).
//
// Funções puras (sem banco). Regra central, igual à Fase 1: o que não foi informado
// nunca vira zero. Taxas sempre dizem o denominador; sem base → "indisponível".
// As mesmas regras de perda/fechamento estão no banco (constraints), não só aqui.
// ─────────────────────────────────────────────────────────────────────────────

export const ETAPAS = [
  'novo_contato', 'aguardando_primeiro_atendimento', 'contato_realizado', 'lead_em_qualificacao',
  'lead_qualificado', 'reuniao_agendada', 'reuniao_realizada', 'proposta_em_elaboracao',
  'proposta_enviada', 'em_negociacao', 'contrato_fechado', 'contrato_perdido',
  'lead_desqualificado', 'follow_up_futuro',
] as const
export type Etapa = (typeof ETAPAS)[number]

export const ETAPAS_ENCERRADAS: readonly Etapa[] = ['contrato_fechado', 'contrato_perdido', 'lead_desqualificado']
export const ETAPAS_ABERTAS: readonly Etapa[] = ETAPAS.filter(e => !ETAPAS_ENCERRADAS.includes(e))
const ETAPAS_COM_MOTIVO: readonly Etapa[] = ['contrato_perdido', 'lead_desqualificado']

export const MOTIVOS_PERDA = [
  'preco', 'concorrente', 'sem_retorno_cliente', 'sem_retorno_escritorio', 'demora_atendimento',
  'servico_incompativel', 'sem_capacidade_financeira', 'falta_interesse', 'proposta_recusada',
  'contratacao_postergada', 'outro',
] as const
export type MotivoPerda = (typeof MOTIVOS_PERDA)[number]

export const ROTULO_ETAPA: Record<Etapa, string> = {
  novo_contato: 'Novo contato',
  aguardando_primeiro_atendimento: 'Aguardando primeiro atendimento',
  contato_realizado: 'Contato realizado',
  lead_em_qualificacao: 'Lead em qualificação',
  lead_qualificado: 'Lead qualificado',
  reuniao_agendada: 'Reunião agendada',
  reuniao_realizada: 'Reunião realizada',
  proposta_em_elaboracao: 'Proposta em elaboração',
  proposta_enviada: 'Proposta enviada',
  em_negociacao: 'Em negociação',
  contrato_fechado: 'Contrato fechado',
  contrato_perdido: 'Contrato perdido',
  lead_desqualificado: 'Lead desqualificado',
  follow_up_futuro: 'Follow-up futuro',
}

export const ROTULO_MOTIVO: Record<MotivoPerda, string> = {
  preco: 'Preço',
  concorrente: 'Escolheu concorrente',
  sem_retorno_cliente: 'Sem retorno do cliente',
  sem_retorno_escritorio: 'Sem retorno do escritório',
  demora_atendimento: 'Demora no atendimento',
  servico_incompativel: 'Serviço incompatível',
  sem_capacidade_financeira: 'Sem capacidade financeira',
  falta_interesse: 'Falta de interesse',
  proposta_recusada: 'Proposta recusada',
  contratacao_postergada: 'Contratação postergada',
  outro: 'Outro (com justificativa)',
}

export const TIPOS_INTERACAO = ['ligacao', 'reuniao', 'whatsapp', 'email', 'nota'] as const
export const ROTULO_INTERACAO: Record<(typeof TIPOS_INTERACAO)[number], string> = {
  ligacao: 'Ligação', reuniao: 'Reunião', whatsapp: 'WhatsApp', email: 'E-mail', nota: 'Anotação',
}

export type Oportunidade = {
  id: string
  nome: string
  empresa: string | null
  telefone: string | null
  email: string | null
  data_entrada: string
  canal_id: string | null
  campanha_id: string | null
  servico_juridico: string | null
  responsavel_id: string | null
  valor_estimado: number | null
  valor_proposta: number | null
  valor_contratado: number | null
  probabilidade: number | null
  proxima_acao: string | null
  proxima_acao_data: string | null
  ultimo_contato_em: string | null
  etapa: Etapa | string
  etapa_desde: string
  motivo_perda: string | null
  motivo_perda_detalhe: string | null
  data_fechamento: string | null
  cliente_id: string | null
  contrato_id: string | null
  observacoes: string | null
  created_at: string
}

export type Interacao = {
  id: string
  oportunidade_id: string
  tipo: string
  descricao: string
  data_interacao: string
  autor_id: string | null
  created_at: string
}

export type Passagem = { oportunidade_id: string; etapa: string; entrou_em: string; saiu_em: string | null }

// ── Validação (mesma regra do banco) ─────────────────────────────────────────

const DATA_RE = /^\d{4}-\d{2}-\d{2}$/
function ehData(v: unknown): v is string {
  if (typeof v !== 'string' || !DATA_RE.test(v)) return false
  const d = new Date(`${v}T00:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v
}
const erro = (msg: string): { ok: false; erro: string } => ({ ok: false, erro: msg })
const ehObjeto = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

function texto(v: unknown, max: number): string | null | 'invalido' {
  if (v === null) return null
  if (typeof v !== 'string') return 'invalido'
  const t = v.trim()
  if (t.length > max) return 'invalido'
  return t === '' ? null : t
}

const CAMPOS_TEXTO: Array<[string, string, number]> = [
  ['empresa', 'A empresa', 200], ['telefone', 'O telefone', 40], ['email', 'O e-mail', 200],
  ['servico_juridico', 'O serviço jurídico', 200], ['proxima_acao', 'A próxima ação', 300],
  ['observacoes', 'As observações', 4000],
]
const CAMPOS_ID = ['canal_id', 'campanha_id', 'responsavel_id', 'cliente_id', 'contrato_id'] as const
const CAMPOS_VALOR = [
  ['valor_estimado', 'O valor estimado'], ['valor_proposta', 'O valor da proposta'], ['valor_contratado', 'O valor contratado'],
] as const

// cliente_id/contrato_id alimentam o "recebido" (financeiro): só o sócio, que enxerga o financeiro, vincula.
// Sem papel informado, vale a regra mais restrita.
const CAMPOS_FINANCEIROS = ['cliente_id', 'contrato_id']

export function lerOportunidade(corpo: unknown, modo: 'criar' | 'editar', papel: string = 'comercial'): Resultado<Record<string, unknown>> {
  if (!ehObjeto(corpo)) return erro('Corpo da requisição inválido.')
  const d: Record<string, unknown> = {}

  if (modo === 'criar' || 'nome' in corpo) {
    const nome = texto(corpo.nome, 200)
    if (nome === null || nome === 'invalido') return erro('Informe o nome do potencial cliente.')
    d.nome = nome
  }
  for (const [campo, rotulo, max] of CAMPOS_TEXTO) {
    if (!(campo in corpo)) continue
    const t = texto(corpo[campo], max)
    if (t === 'invalido') return erro(`${rotulo} é inválido(a) ou longo(a) demais.`)
    d[campo] = t
  }
  for (const campo of CAMPOS_ID) {
    if (!(campo in corpo)) continue
    if (papel !== 'socio' && CAMPOS_FINANCEIROS.includes(campo)) return erro('Só os sócios podem vincular a oportunidade a um cliente ou contrato.')
    const v = corpo[campo]
    if (v !== null && !ehUUID(v)) return erro(`Vínculo inválido: ${campo}.`)
    d[campo] = v
  }
  for (const campo of ['data_entrada', 'proxima_acao_data'] as const) {
    if (!(campo in corpo)) continue
    const v = corpo[campo]
    if (v !== null && !ehData(v)) return erro('Use datas no formato AAAA-MM-DD.')
    if (v === null && campo === 'data_entrada') return erro('A data de entrada não pode ficar vazia.')
    d[campo] = v
  }
  for (const [campo, rotulo] of CAMPOS_VALOR) {
    if (!(campo in corpo)) continue
    const v = corpo[campo]
    if (v !== null && (typeof v !== 'number' || !Number.isFinite(v) || v < 0)) return erro(`${rotulo} precisa ser um número de zero em diante.`)
    d[campo] = v
  }
  if ('probabilidade' in corpo) {
    const v = corpo.probabilidade
    if (v !== null && (typeof v !== 'number' || !Number.isInteger(v) || v < 0 || v > 100)) return erro('A probabilidade precisa estar entre 0 e 100.')
    d.probabilidade = v
  }

  if ('etapa' in corpo) {
    const etapa = corpo.etapa
    if (typeof etapa !== 'string' || !(ETAPAS as readonly string[]).includes(etapa)) return erro('Etapa inválida.')
    d.etapa = etapa
    if ((ETAPAS_COM_MOTIVO as readonly string[]).includes(etapa)) {
      const motivo = corpo.motivo_perda
      if (typeof motivo !== 'string' || !(MOTIVOS_PERDA as readonly string[]).includes(motivo)) {
        return erro('Informe o motivo da perda ou da desqualificação.')
      }
      const detalhe = texto(corpo.motivo_perda_detalhe ?? null, 1000)
      if (detalhe === 'invalido') return erro('A justificativa é inválida ou longa demais.')
      if (motivo === 'outro' && detalhe === null) return erro('Para o motivo "Outro", escreva a justificativa.')
      d.motivo_perda = motivo
      d.motivo_perda_detalhe = detalhe
    } else {
      d.motivo_perda = null
      d.motivo_perda_detalhe = null
    }
    if (etapa === 'contrato_fechado' && (typeof corpo.valor_contratado !== 'number' || !Number.isFinite(corpo.valor_contratado) || corpo.valor_contratado < 0)) {
      return erro('Para fechar o contrato, informe o valor contratado (os honorários realmente acertados).')
    }
  }
  return { ok: true, dados: d }
}

export function lerInteracao(corpo: unknown): Resultado<{ oportunidade_id: string; tipo: string; descricao: string; data_interacao?: string }> {
  if (!ehObjeto(corpo)) return erro('Corpo da requisição inválido.')
  if (!ehUUID(corpo.oportunidade_id)) return erro('Oportunidade inválida.')
  if (typeof corpo.tipo !== 'string' || !(TIPOS_INTERACAO as readonly string[]).includes(corpo.tipo)) return erro('Tipo de interação inválido.')
  const descricao = texto(corpo.descricao, 4000)
  if (descricao === null || descricao === 'invalido') return erro('Descreva a interação.')
  return { ok: true, dados: { oportunidade_id: corpo.oportunidade_id, tipo: corpo.tipo, descricao } }
}

// ── Indicadores ──────────────────────────────────────────────────────────────

const MS_DIA = 24 * 60 * 60 * 1000
const indisponivel = (motivo: string): Indicador => ({ disponivel: false, motivo })

export type ResumoFunil = {
  total: number
  abertas: number
  porEtapa: Record<Etapa, number>
  valorEstimadoAberto: ReturnType<typeof somar>
  valorPropostoAberto: ReturnType<typeof somar>
  valorContratado: ReturnType<typeof somar>
}

export function resumoDoFunil(ops: Oportunidade[]): ResumoFunil {
  const porEtapa = Object.fromEntries(ETAPAS.map(e => [e, 0])) as Record<Etapa, number>
  for (const o of ops) if (o.etapa in porEtapa) porEtapa[o.etapa as Etapa] += 1
  const abertas = ops.filter(o => (ETAPAS_ABERTAS as readonly string[]).includes(o.etapa))
  const fechadas = ops.filter(o => o.etapa === 'contrato_fechado')
  return {
    total: ops.length,
    abertas: abertas.length,
    porEtapa,
    valorEstimadoAberto: somar(abertas.map(o => o.valor_estimado)),
    valorPropostoAberto: somar(abertas.map(o => o.valor_proposta)),
    valorContratado: somar(fechadas.map(o => o.valor_contratado)),
  }
}

/** Das oportunidades que chegaram em `de`, quantas chegaram em `para` (cada oportunidade conta uma vez). */
export function conversaoEntreEtapas(passagens: Passagem[], de: Etapa, para: Etapa): Indicador {
  const chegouEm = (etapa: string) => new Set(passagens.filter(p => p.etapa === etapa).map(p => p.oportunidade_id))
  const origem = chegouEm(de)
  if (origem.size === 0) return indisponivel(`nenhuma oportunidade chegou em "${ROTULO_ETAPA[de]}" ainda`)
  const destino = chegouEm(para)
  const seguiram = [...origem].filter(id => destino.has(id)).length
  return {
    disponivel: true,
    valor: (seguiram / origem.size) * 100,
    denominador: { rotulo: `oportunidades que chegaram em "${ROTULO_ETAPA[de]}"`, valor: origem.size },
    formula: `oportunidades que chegaram em "${ROTULO_ETAPA[para]}" ÷ oportunidades que chegaram em "${ROTULO_ETAPA[de]}" × 100`,
  }
}

/** Tempo médio de permanência por etapa, só com permanências já concluídas. Sem amostra → null. */
export function tempoMedioPorEtapa(passagens: Passagem[]): Record<Etapa, { dias: number; amostra: number } | null> {
  const r = {} as Record<Etapa, { dias: number; amostra: number } | null>
  for (const etapa of ETAPAS) {
    const concluidas = passagens.filter(p => p.etapa === etapa && p.saiu_em)
    if (concluidas.length === 0) { r[etapa] = null; continue }
    const total = concluidas.reduce((a, p) => a + (new Date(p.saiu_em as string).getTime() - new Date(p.entrou_em).getTime()), 0)
    r[etapa] = { dias: total / concluidas.length / MS_DIA, amostra: concluidas.length }
  }
  return r
}

export type AnalisePerdas = {
  total: number
  perdidos: number
  desqualificados: number
  motivos: Array<{ motivo: string; quantidade: number; percentual: number }>
  valorPerdido: ReturnType<typeof somar>
}

export function perdasPorMotivo(ops: Oportunidade[]): AnalisePerdas {
  const perdidos = ops.filter(o => o.etapa === 'contrato_perdido')
  const desqualificados = ops.filter(o => o.etapa === 'lead_desqualificado')
  const todos = [...perdidos, ...desqualificados]
  const contagem = new Map<string, number>()
  for (const o of todos) contagem.set(o.motivo_perda ?? 'sem_motivo', (contagem.get(o.motivo_perda ?? 'sem_motivo') ?? 0) + 1)
  const motivos = [...contagem.entries()]
    .map(([motivo, quantidade]) => ({ motivo, quantidade, percentual: (quantidade / todos.length) * 100 }))
    .sort((a, b) => b.quantidade - a.quantidade)
  return {
    total: todos.length,
    perdidos: perdidos.length,
    desqualificados: desqualificados.length,
    motivos,
    valorPerdido: somar(perdidos.map(o => o.valor_proposta ?? o.valor_estimado)),
  }
}

export type DesempenhoArea = {
  area: string
  total: number
  abertas: number
  fechados: number
  perdidos: number
  taxaFechamento: Indicador
  honorariosContratados: ReturnType<typeof somar>
  ticketMedio: number | null
}

export function desempenhoPorArea(ops: Oportunidade[]): DesempenhoArea[] {
  const grupos = new Map<string, Oportunidade[]>()
  for (const o of ops) {
    const area = o.servico_juridico?.trim() || 'Não informada'
    grupos.set(area, [...(grupos.get(area) ?? []), o])
  }
  return [...grupos.entries()].map(([area, lista]) => {
    const fechadosL = lista.filter(o => o.etapa === 'contrato_fechado')
    const perdidos = lista.filter(o => o.etapa === 'contrato_perdido').length
    const decididos = fechadosL.length + perdidos
    const comValor = fechadosL.filter((o): o is Oportunidade & { valor_contratado: number } => o.valor_contratado !== null)
    return {
      area,
      total: lista.length,
      abertas: lista.filter(o => (ETAPAS_ABERTAS as readonly string[]).includes(o.etapa)).length,
      fechados: fechadosL.length,
      perdidos,
      taxaFechamento: decididos === 0
        ? indisponivel('nenhum negócio decidido (fechado ou perdido) nesta área ainda')
        : {
            disponivel: true as const,
            valor: (fechadosL.length / decididos) * 100,
            denominador: { rotulo: 'negócios decididos (fechados + perdidos)', valor: decididos },
            formula: 'contratos fechados ÷ (fechados + perdidos) × 100',
          },
      honorariosContratados: somar(fechadosL.map(o => o.valor_contratado)),
      ticketMedio: comValor.length === 0 ? null : comValor.reduce((a, o) => a + o.valor_contratado, 0) / comValor.length,
    }
  }).sort((a, b) => b.total - a.total)
}

// ── Alertas ──────────────────────────────────────────────────────────────────

export type TipoAlertaFunil = 'lead_sem_contato' | 'proposta_sem_retorno' | 'proxima_acao_vencida'
export type AlertaFunil = { tipo: TipoAlertaFunil; oportunidadeId: string; mensagem: string }

function diasDesde(iso: string, hoje: Date): number {
  const base = DATA_RE.test(iso) ? new Date(`${iso}T00:00:00Z`) : new Date(iso)
  return Math.floor((hoje.getTime() - base.getTime()) / MS_DIA)
}

export function alertasDoFunil(
  ops: Oportunidade[], config: { dias_lead_sem_contato: number; dias_proposta_sem_retorno: number }, hoje: Date,
): AlertaFunil[] {
  const alertas: AlertaFunil[] = []
  const hojeISO = hoje.toISOString().slice(0, 10)
  for (const o of ops) {
    if (!(ETAPAS_ABERTAS as readonly string[]).includes(o.etapa)) continue

    if ((o.etapa === 'novo_contato' || o.etapa === 'aguardando_primeiro_atendimento') && !o.ultimo_contato_em) {
      const dias = diasDesde(o.data_entrada, hoje)
      if (dias > config.dias_lead_sem_contato) {
        alertas.push({ tipo: 'lead_sem_contato', oportunidadeId: o.id, mensagem: `${o.nome} entrou há ${dias} dias e ainda não tem nenhum contato registrado (limite configurado: ${config.dias_lead_sem_contato}).` })
      }
    }
    if (o.etapa === 'proposta_enviada') {
      const referencia = o.ultimo_contato_em && o.ultimo_contato_em > o.etapa_desde ? o.ultimo_contato_em : o.etapa_desde
      const dias = diasDesde(referencia, hoje)
      if (dias > config.dias_proposta_sem_retorno) {
        alertas.push({ tipo: 'proposta_sem_retorno', oportunidadeId: o.id, mensagem: `A proposta para ${o.nome} foi enviada e não há registro de retorno há ${dias} dias (limite configurado: ${config.dias_proposta_sem_retorno}).` })
      }
    }
    if (o.proxima_acao_data && o.proxima_acao_data < hojeISO) {
      alertas.push({ tipo: 'proxima_acao_vencida', oportunidadeId: o.id, mensagem: `A próxima ação de ${o.nome}${o.proxima_acao ? ` ("${o.proxima_acao}")` : ''} estava marcada para ${o.proxima_acao_data.split('-').reverse().join('/')}.` })
    }
  }
  return alertas
}

// ── Honorários recebidos (vêm das cobranças pagas) ───────────────────────────

export type CobrancaPaga = { cliente_id: string | null; contrato_id: string | null; valor_pago: number | null }
export type Recebido = { valor: number | null; criterio: 'nao_fechada' | 'sem_vinculo' | 'contrato' | 'cliente' }

/**
 * "Contratado" (o que se acertou) e "recebido" (o que entrou) são coisas diferentes.
 * O recebido só existe com vínculo: por contrato quando há; senão por cliente (critério mais amplo,
 * pode incluir cobranças de outros assuntos do mesmo cliente — a tela avisa). Sem cobrança paga → null.
 */
export function honorariosRecebidos(o: Oportunidade, cobrancas: CobrancaPaga[]): Recebido {
  if (o.etapa !== 'contrato_fechado') return { valor: null, criterio: 'nao_fechada' }
  const porContrato = !!o.contrato_id
  if (!porContrato && !o.cliente_id) return { valor: null, criterio: 'sem_vinculo' }
  const pagas = cobrancas.filter(c => c.valor_pago !== null && (porContrato ? c.contrato_id === o.contrato_id : c.cliente_id === o.cliente_id))
  return {
    valor: pagas.length === 0 ? null : pagas.reduce((a, c) => a + (c.valor_pago as number), 0),
    criterio: porContrato ? 'contrato' : 'cliente',
  }
}
