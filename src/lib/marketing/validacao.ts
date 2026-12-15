// ─────────────────────────────────────────────────────────────────────────────
// Marketing — validação de entrada das APIs. Nenhum dado vai ao banco sem passar aqui.
//
// Convenção: campo AUSENTE (undefined) = "não mexer"; null = "limpar / não informado";
// 0 = dado real. Texto vazio NUNCA vira zero. Campos protegidos (id, criado_por,
// metricas_atualizadas_*) não são lidos do corpo: o servidor os define.
// ─────────────────────────────────────────────────────────────────────────────

export type Resultado<T> = { ok: true; dados: T } | { ok: false; erro: string }

export const STATUS_CAMPANHA = [
  'em_planejamento', 'aguardando_aprovacao', 'aprovada', 'ativa', 'pausada',
  'encerrada', 'cancelada', 'aguardando_informacoes',
] as const
export const PRIORIDADES = ['baixa', 'media', 'alta', 'urgente'] as const
export const SITUACOES_CANAL = ['em_analise', 'planejado', 'ativo', 'pausado', 'encerrado'] as const

/** Campos de resultado: contadores inteiros ≥ 0. */
export const METRICAS_INTEIRAS = [
  'impressoes', 'alcance', 'cliques', 'leads', 'leads_qualificados', 'reunioes', 'propostas', 'contratos',
] as const
/** Campos em dinheiro ≥ 0. */
export const METRICAS_DINHEIRO = ['receita_gerada', 'orcamento_diario', 'orcamento_total'] as const
export const METRICAS_NAO_APLICAVEIS = [...METRICAS_INTEIRAS, ...METRICAS_DINHEIRO] as const

const CAMPOS_TEXTO = [
  'objetivo', 'servico_juridico', 'publico_alvo', 'regiao', 'agencia_prestador', 'criativos', 'observacoes',
] as const

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const DATA_RE = /^\d{4}-\d{2}-\d{2}$/

export const ehUUID = (v: unknown): v is string => typeof v === 'string' && UUID_RE.test(v)

function ehData(v: unknown): v is string {
  if (typeof v !== 'string' || !DATA_RE.test(v)) return false
  const d = new Date(`${v}T00:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v
}

const erro = (msg: string): { ok: false; erro: string } => ({ ok: false, erro: msg })
const ehObjeto = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

function texto(v: unknown, max = 2000): string | null | 'invalido' {
  if (v === null) return null
  if (typeof v !== 'string') return 'invalido'
  const t = v.trim()
  if (t.length > max) return 'invalido'
  return t === '' ? null : t
}

export function lerCampanha(corpo: unknown, modo: 'criar' | 'editar'): Resultado<Record<string, unknown>> {
  if (!ehObjeto(corpo)) return erro('Corpo da requisição inválido.')
  const d: Record<string, unknown> = {}

  if (modo === 'criar' || 'nome' in corpo) {
    const nome = texto(corpo.nome, 200)
    if (nome === null || nome === 'invalido') return erro('Informe o nome da campanha.')
    d.nome = nome
  }
  if (modo === 'criar' || 'canal_id' in corpo) {
    if (!ehUUID(corpo.canal_id)) return erro('Escolha o canal da campanha.')
    d.canal_id = corpo.canal_id
  }
  if ('status' in corpo) {
    if (!(STATUS_CAMPANHA as readonly string[]).includes(corpo.status as string)) return erro('Situação da campanha inválida.')
    d.status = corpo.status
  }
  if ('responsavel_id' in corpo) {
    if (corpo.responsavel_id !== null && !ehUUID(corpo.responsavel_id)) return erro('Responsável inválido.')
    d.responsavel_id = corpo.responsavel_id
  }
  for (const c of CAMPOS_TEXTO) {
    if (!(c in corpo)) continue
    const t = texto(corpo[c])
    if (t === 'invalido') return erro(`Campo "${c}" inválido.`)
    d[c] = t
  }
  if ('link_plataforma' in corpo) {
    const t = texto(corpo.link_plataforma, 500)
    if (t === 'invalido') return erro('Link inválido.')
    if (t !== null && !/^https?:\/\//i.test(t)) return erro('O link da plataforma precisa começar com http:// ou https://.')
    d.link_plataforma = t
  }
  for (const c of METRICAS_INTEIRAS) {
    if (!(c in corpo)) continue
    const v = corpo[c]
    if (v !== null && !(typeof v === 'number' && Number.isInteger(v) && v >= 0)) return erro(`"${c}" precisa ser um número inteiro maior ou igual a zero (ou vazio, se não informado).`)
    d[c] = v
  }
  for (const c of METRICAS_DINHEIRO) {
    if (!(c in corpo)) continue
    const v = corpo[c]
    if (v !== null && !(typeof v === 'number' && Number.isFinite(v) && v >= 0)) return erro(`"${c}" precisa ser um valor maior ou igual a zero (ou vazio, se não informado).`)
    d[c] = v
  }
  for (const c of ['data_inicio', 'data_prevista_fim'] as const) {
    if (!(c in corpo)) continue
    if (corpo[c] !== null && !ehData(corpo[c])) return erro('Datas devem estar no formato AAAA-MM-DD.')
    d[c] = corpo[c]
  }
  if ('nao_aplicavel' in corpo) {
    const v = corpo.nao_aplicavel
    if (!Array.isArray(v) || !v.every(x => (METRICAS_NAO_APLICAVEIS as readonly string[]).includes(x as string))) return erro('Lista de campos "não aplicáveis" inválida.')
    d.nao_aplicavel = [...new Set(v as string[])]
  }

  if (typeof d.leads === 'number' && typeof d.leads_qualificados === 'number' && d.leads_qualificados > d.leads) {
    return erro('Leads qualificados não podem ser mais que os leads.')
  }
  if (typeof d.data_inicio === 'string' && typeof d.data_prevista_fim === 'string' && d.data_prevista_fim < d.data_inicio) {
    return erro('A data prevista de encerramento não pode ser anterior ao início.')
  }
  if (Object.keys(d).length === 0) return erro('Nenhum campo reconhecido para alterar.')
  return { ok: true, dados: d }
}

export function lerInvestimento(corpo: unknown): Resultado<{
  canal_id: string; campanha_id: string | null; data: string; valor: number; descricao: string | null
}> {
  if (!ehObjeto(corpo)) return erro('Corpo da requisição inválido.')
  if (!ehUUID(corpo.canal_id)) return erro('Escolha o canal do investimento.')
  if (corpo.campanha_id !== undefined && corpo.campanha_id !== null && !ehUUID(corpo.campanha_id)) return erro('Campanha inválida.')
  if (!ehData(corpo.data)) return erro('Informe a data do gasto (AAAA-MM-DD).')
  if (typeof corpo.valor !== 'number' || !Number.isFinite(corpo.valor) || corpo.valor < 0) return erro('Informe o valor do gasto (zero ou mais).')
  const descricao = corpo.descricao === undefined ? null : texto(corpo.descricao, 500)
  if (descricao === 'invalido') return erro('Descrição inválida.')
  return { ok: true, dados: { canal_id: corpo.canal_id, campanha_id: (corpo.campanha_id as string | null | undefined) ?? null, data: corpo.data, valor: Math.round(corpo.valor * 100) / 100, descricao } }
}

export function lerEstorno(corpo: unknown): Resultado<{ motivo: string }> {
  if (!ehObjeto(corpo)) return erro('Corpo da requisição inválido.')
  const motivo = texto(corpo.motivo, 500)
  if (motivo === null || motivo === 'invalido') return erro('Informe o motivo do estorno.')
  return { ok: true, dados: { motivo } }
}

export function lerOrcamento(corpo: unknown): Resultado<{
  mes: string; canal_id: string | null; valor_aprovado: number; justificativa: string | null
}> {
  if (!ehObjeto(corpo)) return erro('Corpo da requisição inválido.')
  const m = typeof corpo.mes === 'string' ? /^(\d{4})-(\d{2})(?:-(\d{2}))?$/.exec(corpo.mes) : null
  if (!m || Number(m[2]) < 1 || Number(m[2]) > 12) return erro('Informe o mês (AAAA-MM).')
  if (typeof corpo.valor_aprovado !== 'number' || !Number.isFinite(corpo.valor_aprovado) || corpo.valor_aprovado < 0) return erro('Informe o valor aprovado (zero ou mais).')
  if (corpo.canal_id !== undefined && corpo.canal_id !== null && !ehUUID(corpo.canal_id)) return erro('Canal inválido.')
  const justificativa = corpo.justificativa === undefined ? null : texto(corpo.justificativa, 1000)
  if (justificativa === 'invalido') return erro('Justificativa inválida.')
  return { ok: true, dados: {
    mes: `${m[1]}-${m[2]}-01`,
    canal_id: (corpo.canal_id as string | null | undefined) ?? null,
    valor_aprovado: Math.round(corpo.valor_aprovado * 100) / 100,
    justificativa,
  } }
}

export function lerSolicitacao(corpo: unknown): Resultado<{
  assunto: string; descricao: string | null; destinatario_id: string | null; prazo: string | null; prioridade: (typeof PRIORIDADES)[number]
}> {
  if (!ehObjeto(corpo)) return erro('Corpo da requisição inválido.')
  const assunto = texto(corpo.assunto, 200)
  if (assunto === null || assunto === 'invalido') return erro('Informe o assunto.')
  const descricao = corpo.descricao === undefined ? null : texto(corpo.descricao, 4000)
  if (descricao === 'invalido') return erro('Descrição inválida.')
  if (corpo.destinatario_id !== undefined && corpo.destinatario_id !== null && !ehUUID(corpo.destinatario_id)) return erro('Destinatário inválido.')
  if (corpo.prazo !== undefined && corpo.prazo !== null && !ehData(corpo.prazo)) return erro('Prazo deve estar no formato AAAA-MM-DD.')
  const prioridade = corpo.prioridade === undefined ? 'media' : corpo.prioridade
  if (!(PRIORIDADES as readonly string[]).includes(prioridade as string)) return erro('Prioridade inválida.')
  return { ok: true, dados: {
    assunto, descricao,
    destinatario_id: (corpo.destinatario_id as string | null | undefined) ?? null,
    prazo: (corpo.prazo as string | null | undefined) ?? null,
    prioridade: prioridade as (typeof PRIORIDADES)[number],
  } }
}

export function lerCanal(corpo: unknown, modo: 'criar' | 'editar'): Resultado<Record<string, unknown>> {
  if (!ehObjeto(corpo)) return erro('Corpo da requisição inválido.')
  const d: Record<string, unknown> = {}
  if (modo === 'criar') {
    const nome = texto(corpo.nome, 120)
    if (nome === null || nome === 'invalido') return erro('Informe o nome do canal.')
    d.nome = nome
    d.tipo = 'outro'
  }
  if ('situacao' in corpo) {
    if (!(SITUACOES_CANAL as readonly string[]).includes(corpo.situacao as string)) return erro('Situação do canal inválida.')
    d.situacao = corpo.situacao
  }
  if ('paga' in corpo) {
    if (typeof corpo.paga !== 'boolean') return erro('Campo "paga" inválido.')
    d.paga = corpo.paga
  }
  if ('responsavel_id' in corpo) {
    if (corpo.responsavel_id !== null && !ehUUID(corpo.responsavel_id)) return erro('Responsável inválido.')
    d.responsavel_id = corpo.responsavel_id
  }
  for (const c of ['fonte_informacoes', 'observacoes'] as const) {
    if (!(c in corpo)) continue
    const t = texto(corpo[c])
    if (t === 'invalido') return erro(`Campo "${c}" inválido.`)
    d[c] = t
  }
  if (Object.keys(d).length === 0) return erro('Nenhum campo reconhecido para alterar.')
  return { ok: true, dados: d }
}

/** "Em atraso" não é um status gravável: é calculado pelo prazo. */
export const STATUS_SOLICITACAO = ['pendente', 'visualizada', 'em_andamento', 'respondida', 'concluida'] as const

export function lerStatusSolicitacao(corpo: unknown): Resultado<{ status: (typeof STATUS_SOLICITACAO)[number] }> {
  if (!ehObjeto(corpo) || !(STATUS_SOLICITACAO as readonly string[]).includes(corpo.status as string)) return erro('Status inválido.')
  return { ok: true, dados: { status: corpo.status as (typeof STATUS_SOLICITACAO)[number] } }
}

const LIMITES_CONFIG: Record<string, { min: number; max: number }> = {
  dias_sem_atualizacao: { min: 1, max: 90 },
  orcamento_alerta_percentual: { min: 1, max: 100 },
  dias_lead_sem_contato: { min: 1, max: 90 },
  dias_proposta_sem_retorno: { min: 1, max: 90 },
}

export function lerConfig(corpo: unknown): Resultado<{ chave: string; valor: number }> {
  if (!ehObjeto(corpo) || typeof corpo.chave !== 'string' || !Object.prototype.hasOwnProperty.call(LIMITES_CONFIG, corpo.chave)) return erro('Configuração desconhecida.')
  const { min, max } = LIMITES_CONFIG[corpo.chave]
  if (typeof corpo.valor !== 'number' || !Number.isFinite(corpo.valor) || corpo.valor < min || corpo.valor > max) return erro(`O valor precisa estar entre ${min} e ${max}.`)
  return { ok: true, dados: { chave: corpo.chave, valor: corpo.valor } }
}
