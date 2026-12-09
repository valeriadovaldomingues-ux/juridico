import { createHash, randomUUID, timingSafeEqual } from 'node:crypto'
import type { UserRole } from '../types'
import type { Cobranca, CobrancaDuplicateKey, CobrancaInsertRow, CobrancaUpdateRow } from '../types/cobrancas'
import { addMonthsKeepingDay, normalizeCobrancaInput, statusForDueDate } from './cobrancas'
import { handleInterWebhook, mapInterStatusToInternal, normalizeInterChargeResponse, sanitizeInterError, type NormalizedInterChargeResponse } from './interClient'
import type { CobrancasStore } from './cobrancas-store'
import { avaliarBaixa, extrairPagamento, statusDaSituacaoInter } from './cobrancas-pagamento'

export const COBRANCAS_ALLOWED_ROLES = ['administrativo', 'gerente', 'socio'] as const
export const WEBHOOK_MAX_BYTES = 256 * 1024
const INTER_SYNC_RETRYABLE_STATUS_CODES = new Set([404, 409, 425, 429, 503])
const DEFAULT_INTER_SYNC_ATTEMPTS = 1
const DEFAULT_INTER_SYNC_RETRY_DELAY_MS = 350
const DEFAULT_INTER_EMISSION_ATTEMPTS = 3
const DELETABLE_STATUS = new Set(['rascunho', 'pendente', 'em_aberto', 'erro_emissao'])

export interface InterGateway {
  createInterCharge(input: {
    id: string
    idempotencyKey: string
    valor: number
    data_vencimento: string
    descricao: string
    cliente?: {
      nome?: string | null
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
  }): Promise<Record<string, unknown>>
  getInterCharge(interCobrancaId: string): Promise<Record<string, unknown>>
}

export type ActionResult<T> =
  | { ok: true; status: number; data: T }
  | { ok: false; status: number; error: string }

export interface WebhookHeadersLike {
  get(name: string): string | null
}

function ok<T>(status: number, data: T): ActionResult<T> {
  return { ok: true, status, data }
}

function fail(error: string, status = 400): ActionResult<never> {
  return { ok: false, status, error }
}

function canAccess(role: UserRole) {
  return COBRANCAS_ALLOWED_ROLES.includes(role as (typeof COBRANCAS_ALLOWED_ROLES)[number])
}

function hasInterEmissionEvidence(cobranca: Cobranca) {
  return Boolean(
    cobranca.inter_cobranca_id ||
    cobranca.nosso_numero ||
    cobranca.linha_digitavel ||
    cobranca.codigo_barras ||
    cobranca.pix_qrcode ||
    cobranca.pix_copia_cola ||
    cobranca.boleto_pdf_url ||
    cobranca.inter_status ||
    cobranca.payload_criacao ||
    cobranca.payload_ultimo_status
  )
}

function duplicateKeyFor(input: Pick<CobrancaDuplicateKey, 'cliente_id' | 'processo_id' | 'valor' | 'data_vencimento' | 'parcela_numero' | 'parcela_total'>) {
  return [
    input.cliente_id,
    input.processo_id ?? 'null',
    input.valor.toFixed(2),
    input.data_vencimento,
    String(input.parcela_numero),
    String(input.parcela_total),
  ].join('|')
}

function delay(ms: number) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

function parseInterApiStatus(error: unknown) {
  const message = error instanceof Error ? error.message : String(error)
  const match = message.match(/^Inter API (\d+):/i)
  return match ? Number(match[1]) : null
}

function isRetryableInterError(error: unknown) {
  const status = parseInterApiStatus(error)
  return status !== null && INTER_SYNC_RETRYABLE_STATUS_CODES.has(status)
}

function resolveSyncedStatus(currentStatus: Cobranca['status'], receivedStatus: Cobranca['status'], dataVencimento: string) {
  if (currentStatus === 'paga') return 'paga'
  if (currentStatus === 'cancelada' && receivedStatus !== 'paga') return 'cancelada'
  if (receivedStatus === 'paga') return 'paga'
  if (receivedStatus === 'cancelada') return 'cancelada'
  if (receivedStatus === 'processando') return currentStatus === 'cancelada' ? 'cancelada' : 'processando'
  return statusForDueDate(receivedStatus, dataVencimento) as Cobranca['status']
}

function buildSyncedPatch(
  cobranca: Cobranca,
  normalized: NormalizedInterChargeResponse | null,
  payload: Record<string, unknown> | null,
  ready: boolean,
): CobrancaUpdateRow {
  const interStatus = normalized?.inter_status ?? cobranca.inter_status
  const receivedStatus = mapInterStatusToInternal(interStatus)
  const status = ready
    ? resolveSyncedStatus(cobranca.status, receivedStatus, cobranca.data_vencimento)
    : (
      cobranca.status === 'paga'
        ? 'paga'
        : cobranca.status === 'cancelada'
          ? 'cancelada'
          : ['rascunho', 'pendente', 'erro_emissao', 'processando'].includes(cobranca.status)
            ? 'processando'
            : cobranca.status
    )

  const patch: CobrancaUpdateRow = {
    status,
    inter_status: interStatus,
    payload_ultimo_status: payload ?? cobranca.payload_ultimo_status,
    erro_emissao: null,
  }

  if (normalized?.inter_cobranca_id && !cobranca.inter_cobranca_id) {
    patch.inter_cobranca_id = normalized.inter_cobranca_id
  }

  if (ready && normalized) {
    patch.nosso_numero = normalized.nosso_numero ?? cobranca.nosso_numero
    patch.linha_digitavel = normalized.linha_digitavel ?? cobranca.linha_digitavel
    patch.codigo_barras = normalized.codigo_barras ?? cobranca.codigo_barras
    patch.pix_qrcode = normalized.pix_qrcode ?? cobranca.pix_qrcode
    patch.pix_copia_cola = normalized.pix_copia_cola ?? cobranca.pix_copia_cola
    patch.boleto_pdf_url = normalized.boleto_pdf_url ?? cobranca.boleto_pdf_url

    // Pagamento: só vale o que o banco informou. Nada de assumir o valor do boleto nem a data de hoje.
    // Boleto já pago é definitivo: não mexe nos dados do pagamento nem na marca de conferência.
    if (cobranca.status !== 'paga') {
      const pagamento = extrairPagamento((payload ?? {}) as Record<string, unknown>)
      if (pagamento.valorRecebido === null && normalized.paidValue !== null) pagamento.valorRecebido = normalized.paidValue
      if (!pagamento.dataHoraSituacao && normalized.paidAt) pagamento.dataHoraSituacao = normalized.paidAt
      if (!pagamento.situacao && interStatus) pagamento.situacao = interStatus.toUpperCase()

      if (statusDaSituacaoInter(pagamento.situacao) === 'paga') {
        const baixa = avaliarBaixa({
          valor: Number(cobranca.valor),
          data_vencimento: cobranca.data_vencimento,
          status: cobranca.status,
          data_pagamento: cobranca.data_pagamento,
          valor_pago: cobranca.valor_pago,
        }, pagamento)
        patch.status = baixa.status as Cobranca['status']
        patch.valor_pago = baixa.valor_pago
        patch.data_pagamento = baixa.data_pagamento
        patch.forma_pagamento = baixa.forma_pagamento
        patch.pagamento_parcial = baixa.pagamento_parcial
        patch.pagamento_a_conferir = baixa.pagamento_a_conferir
      } else if (patch.status === 'paga') {
        // Os dois lados discordam sobre o que "pago" significa: marca como paga, mas pede conferência.
        patch.valor_pago = normalized.paidValue
        patch.data_pagamento = normalized.paidAt
        patch.pagamento_a_conferir = true
      }
    }
  } else if (receivedStatus === 'processando' && ['emitida', 'erro_emissao', 'pendente', 'rascunho'].includes(cobranca.status)) {
    patch.status = 'processando'
  }

  return patch
}

async function fetchInterChargeSnapshot(input: {
  inter: Pick<InterGateway, 'getInterCharge'>
  interCobrancaId: string
  attempts?: number
  retryDelayMs?: number
}): Promise<{
  ready: boolean
  payload: Record<string, unknown> | null
  normalized: NormalizedInterChargeResponse | null
}> {
  const attempts = Math.max(1, Math.trunc(input.attempts ?? DEFAULT_INTER_SYNC_ATTEMPTS))
  const retryDelayMs = Math.max(0, Math.trunc(input.retryDelayMs ?? DEFAULT_INTER_SYNC_RETRY_DELAY_MS))
  let lastPayload: Record<string, unknown> | null = null
  let lastNormalized: NormalizedInterChargeResponse | null = null

  for (let index = 0; index < attempts; index += 1) {
    try {
      const payload = await input.inter.getInterCharge(input.interCobrancaId)
      const normalized = normalizeInterChargeResponse(payload)
      const receivedStatus = mapInterStatusToInternal(normalized.inter_status)
      lastPayload = payload
      lastNormalized = normalized

      if (receivedStatus !== 'processando') {
        return { ready: true, payload, normalized }
      }
    } catch (error) {
      if (!isRetryableInterError(error)) {
        throw error
      }
    }

    if (index < attempts - 1) {
      await delay(retryDelayMs * (index + 1))
    }
  }

  return { ready: false, payload: lastPayload, normalized: lastNormalized }
}

function parseDateMonth(month: string) {
  const [year, mm] = month.split('-').map(Number)
  return new Date(year, mm, 1)
}

async function validateProcessLink(store: CobrancasStore, clienteId: string, processoId: string | null) {
  if (!processoId) return null
  const processo = await store.findProcessoById(processoId)
  if (!processo) return 'Processo vinculado nao encontrado.'
  if (processo.cliente_id !== clienteId) return 'Processo vinculado nao pertence ao cliente informado.'
  return null
}

function buildInsertRow(base: {
  cliente_id: string
  contrato_id: string | null
  processo_id: string | null
  valor: number
  data_vencimento: string
  descricao: string
  parcela_numero: number
  parcela_total: number
  created_by: string
  status: CobrancaInsertRow['status']
  tipo_caso?: CobrancaInsertRow['tipo_caso']
  percentual_exito?: string | null
}): CobrancaInsertRow {
  return {
    cliente_id: base.cliente_id,
    contrato_id: base.contrato_id,
    processo_id: base.processo_id,
    valor: base.valor,
    data_vencimento: base.data_vencimento,
    descricao: base.descricao,
    parcela_numero: base.parcela_numero,
    parcela_total: base.parcela_total,
    status: base.status,
    tipo_caso: base.tipo_caso ?? null,
    percentual_exito: base.percentual_exito ?? null,
    inter_status: null,
    inter_cobranca_id: null,
    nosso_numero: null,
    linha_digitavel: null,
    codigo_barras: null,
    pix_qrcode: null,
    pix_copia_cola: null,
    boleto_pdf_url: null,
    data_pagamento: null,
    valor_pago: null,
    payload_criacao: null,
    payload_ultimo_status: null,
    erro_emissao: null,
    idempotency_key: randomUUID(),
    created_by: base.created_by,
  }
}

export async function createSingleCobrancaAction(input: {
  role: UserRole
  userId: string
  store: CobrancasStore
  body: Partial<Parameters<typeof normalizeCobrancaInput>[0]>
}): Promise<ActionResult<Cobranca>> {
  if (!canAccess(input.role)) return fail('Sem permissao para esta operacao.', 403)

  let normalized
  try {
    normalized = normalizeCobrancaInput(input.body)
  } catch (error) {
    return fail(error instanceof Error ? error.message : 'Dados invalidos.', 400)
  }

  const relationError = await validateProcessLink(input.store, normalized.cliente_id, normalized.processo_id)
  if (relationError) return fail(relationError, 400)

  const duplicate = await input.store.findDuplicateCharge({
    cliente_id: normalized.cliente_id,
    processo_id: normalized.processo_id,
    valor: normalized.valor,
    data_vencimento: normalized.data_vencimento,
    parcela_numero: normalized.parcela_numero,
    parcela_total: normalized.parcela_total,
  })

  if (duplicate) return fail('Ja existe uma cobranca para esta parcela.', 409)

  const created = await input.store.createCharge(
    buildInsertRow({
      ...normalized,
      status: statusForDueDate('pendente', normalized.data_vencimento) as CobrancaInsertRow['status'],
      created_by: input.userId,
    }),
  )

  await input.store.insertEvent({
    cobranca_id: created.id,
    tipo: 'criacao_manual',
    status_novo: created.status,
    payload: normalized,
    created_by: input.userId,
  })
  await input.store.insertLog({
    cobranca_id: created.id,
    acao: 'criacao_cobranca',
    payload: normalized,
    usuario_id: input.userId,
  })

  return ok(201, created)
}

export async function createRecurringCobrancasAction(input: {
  role: UserRole
  userId: string
  store: CobrancasStore
  body: {
    cliente_id?: string
    contrato_id?: string | null
    processo_id?: string | null
    valor?: number | string
    data_vencimento_inicial?: string
    quantidade_parcelas?: number | string
    dia_vencimento?: number | string
    descricao?: string
    // Advocacia de partido vs. ação isolada (ver src/lib/documentos/schema.ts
    // pro mesmo conceito no gerador de documentos).
    tipo_caso?: string
    percentual_exito?: string
    // Só relevante pra 'partido': mensalidade em dobro em dezembro.
    parcela_extra_dezembro?: boolean
    // Alternativa a `valor` fixo: um valor por parcela (mesmo tamanho de
    // quantidade_parcelas), pra contratos de partido cujo valor muda ao
    // longo da vigência.
    valores_mensais?: Array<number | string>
  }
}): Promise<ActionResult<Cobranca[]>> {
  if (!canAccess(input.role)) return fail('Sem permissao para esta operacao.', 403)

  const clienteId = input.body.cliente_id?.trim()
  const descricao = input.body.descricao?.trim()
  const vencimentoInicial = input.body.data_vencimento_inicial
  const valor = Number(input.body.valor)
  const quantidade = Number(input.body.quantidade_parcelas)
  const diaVencimento = Number(input.body.dia_vencimento)
  const processoId = input.body.processo_id?.trim() || null
  const contratoId = input.body.contrato_id?.trim() || null
  const tipoCaso = input.body.tipo_caso === 'isolado' || input.body.tipo_caso === 'partido' ? input.body.tipo_caso : null
  const percentualExito = input.body.percentual_exito?.trim() || null
  const parcelaExtraDezembro = tipoCaso === 'partido' && input.body.parcela_extra_dezembro === true
  const valoresMensaisRaw = tipoCaso === 'partido' ? input.body.valores_mensais : undefined

  if (!clienteId || !descricao || !vencimentoInicial) {
    return fail('Cliente, vencimento inicial e descricao sao obrigatorios.', 400)
  }
  if (!Number.isInteger(quantidade) || quantidade < 1 || quantidade > 120 || !Number.isInteger(diaVencimento) || diaVencimento < 1 || diaVencimento > 31) {
    return fail('Parcelas ou dia de vencimento invalidos.', 400)
  }

  // R$2,50 é o mínimo aceito pela API de boleto/Pix do Inter — mesma regra
  // de normalizeCobrancaInput, aplicada aqui pros valores mensais/fixo.
  let valoresMensais: number[] | null = null
  if (valoresMensaisRaw) {
    if (!Array.isArray(valoresMensaisRaw) || valoresMensaisRaw.length !== quantidade) {
      return fail('Informe um valor para cada uma das parcelas.', 400)
    }
    valoresMensais = valoresMensaisRaw.map(Number)
    if (valoresMensais.some(v => !Number.isFinite(v) || v < 2.5)) {
      return fail('Cada parcela deve ter valor de pelo menos R$ 2,50.', 400)
    }
  } else if (!Number.isFinite(valor) || valor < 2.5) {
    return fail('Valor deve ser de pelo menos R$ 2,50.', 400)
  }

  const relationError = await validateProcessLink(input.store, clienteId, processoId)
  if (relationError) return fail(relationError, 400)

  const seen = new Set<string>()
  const rows: CobrancaInsertRow[] = []

  for (let index = 0; index < quantidade; index += 1) {
    const dataVencimento = addMonthsKeepingDay(vencimentoInicial, index, diaVencimento)
    const ehDezembro = dataVencimento.slice(5, 7) === '12'
    const valorParcela = valoresMensais
      ? valoresMensais[index]
      : (parcelaExtraDezembro && ehDezembro ? valor * 2 : valor)
    const baseKey: CobrancaDuplicateKey = {
      cliente_id: clienteId,
      processo_id: processoId,
      valor: valorParcela,
      data_vencimento: dataVencimento,
      parcela_numero: index + 1,
      parcela_total: quantidade,
    }
    const keyStr = duplicateKeyFor(baseKey)

    if (seen.has(keyStr)) return fail('Parcelas duplicadas na geracao recorrente.', 409)
    seen.add(keyStr)

    const duplicate = await input.store.findDuplicateCharge(baseKey)
    if (duplicate) return fail(`Ja existe cobranca para a parcela ${index + 1}.`, 409)

    rows.push(buildInsertRow({
      cliente_id: clienteId,
      contrato_id: contratoId,
      processo_id: processoId,
      valor: valorParcela,
      data_vencimento: dataVencimento,
      descricao,
      parcela_numero: index + 1,
      parcela_total: quantidade,
      created_by: input.userId,
      status: statusForDueDate('pendente', dataVencimento) as CobrancaInsertRow['status'],
      tipo_caso: tipoCaso,
      percentual_exito: tipoCaso === 'isolado' ? percentualExito : null,
    }))
  }

  const created = await input.store.createCharges(rows)

  await Promise.all(created.map(cobranca => input.store.insertEvent({
    cobranca_id: cobranca.id,
    tipo: 'criacao_recorrente',
    status_novo: cobranca.status,
    payload: {
      parcela_numero: cobranca.parcela_numero,
      parcela_total: cobranca.parcela_total,
    },
    created_by: input.userId,
  })))

  await input.store.insertLog({
    acao: 'criacao_recorrente',
    detalhe: `${created.length} cobrancas criadas`,
    payload: {
      cliente_id: clienteId,
      contrato_id: contratoId,
      processo_id: processoId,
      valor,
      data_vencimento_inicial: vencimentoInicial,
      quantidade_parcelas: quantidade,
      dia_vencimento: diaVencimento,
      descricao,
    },
    usuario_id: input.userId,
  })

  return ok(201, created)
}

export async function emitInterCobrancaAction(input: {
  role: UserRole
  userId: string | null
  store: CobrancasStore
  inter: InterGateway
  id: string
}): Promise<ActionResult<Cobranca>> {
  if (!canAccess(input.role)) return fail('Sem permissao para esta operacao.', 403)

  const cobranca = await input.store.findCobrancaById(input.id)
  if (!cobranca) return fail('Cobranca nao encontrada.', 404)
  if (cobranca.status === 'paga') return fail('Cobranca ja paga.', 409)
  if (cobranca.inter_cobranca_id && cobranca.status !== 'erro_emissao') {
    return fail('Cobranca ja emitida no Inter.', 409)
  }

  try {
    const payload = await input.inter.createInterCharge({
      id: cobranca.id,
      idempotencyKey: cobranca.idempotency_key,
      valor: Number(cobranca.valor),
      data_vencimento: cobranca.data_vencimento,
      descricao: cobranca.descricao,
      cliente: cobranca.cliente ?? null,
    })

    const normalized = normalizeInterChargeResponse(payload)
    const updated = await input.store.updateCharge(cobranca.id, {
      status: 'processando',
      inter_status: normalized.inter_status ?? 'processando',
      inter_cobranca_id: normalized.inter_cobranca_id || cobranca.inter_cobranca_id,
      payload_criacao: payload,
      payload_ultimo_status: payload,
      erro_emissao: null,
    })

    if (!updated) return fail('Falha ao atualizar cobranca apos emissao.', 500)

    await input.store.insertEvent({
      cobranca_id: cobranca.id,
      tipo: 'emissao_inter',
      status_anterior: cobranca.status,
      status_novo: updated.status,
      payload,
      created_by: input.userId,
    })
    await input.store.insertLog({
      cobranca_id: cobranca.id,
      acao: 'emissao_inter',
      payload,
      usuario_id: input.userId,
    })

    const syncResult = await syncInterCobrancaAction({
      role: input.role,
      userId: input.userId,
      store: input.store,
      inter: input.inter,
      id: cobranca.id,
      attempts: DEFAULT_INTER_EMISSION_ATTEMPTS,
      retryDelayMs: 250,
      auditAction: 'sincronizacao_pos_emissao',
      eventType: 'sincronizacao_pos_emissao',
    })

    if (!syncResult.ok) return syncResult
    return ok(syncResult.status, syncResult.data)
  } catch (error) {
    const message = error instanceof Error ? sanitizeInterError(error.message) : 'Falha desconhecida ao emitir no Inter.'
    const updated = await input.store.updateCharge(cobranca.id, {
      status: 'erro_emissao',
      erro_emissao: message,
    })
    if (!updated) return fail(message, 502)

    await input.store.insertLog({
      cobranca_id: cobranca.id,
      acao: 'erro_emissao_inter',
      detalhe: message,
      usuario_id: input.userId,
    })
    return fail(message, 502)
  }
}

export async function syncInterCobrancaAction(input: {
  role: UserRole
  userId: string | null
  store: CobrancasStore
  inter: Pick<InterGateway, 'getInterCharge'>
  id: string
  attempts?: number
  retryDelayMs?: number
  auditAction?: string
  eventType?: string
}): Promise<ActionResult<Cobranca>> {
  if (!canAccess(input.role)) return fail('Sem permissao para esta operacao.', 403)

  const cobranca = await input.store.findCobrancaById(input.id)
  if (!cobranca) return fail('Cobranca nao encontrada.', 404)
  if (!cobranca.inter_cobranca_id) return fail('Cobranca ainda nao possui identificador do Inter.', 409)

  try {
    const snapshot = await fetchInterChargeSnapshot({
      inter: input.inter,
      interCobrancaId: cobranca.inter_cobranca_id,
      attempts: input.attempts,
      retryDelayMs: input.retryDelayMs,
    })

    const patch = buildSyncedPatch(cobranca, snapshot.normalized, snapshot.payload, snapshot.ready)
    patch.ultima_consulta_inter_em = new Date().toISOString()
    patch.ultima_falha_inter = null
    patch.ultima_falha_inter_em = null
    const updated = await input.store.updateCharge(cobranca.id, patch)

    if (!updated) return fail('Falha ao sincronizar cobranca.', 500)

    const auditAction = input.auditAction ?? 'sincronizacao_manual'
    const eventType = input.eventType ?? auditAction
    const statusChanged = updated.status !== cobranca.status

    if (statusChanged) {
      await input.store.insertEvent({
        cobranca_id: cobranca.id,
        tipo: eventType,
        status_anterior: cobranca.status,
        status_novo: updated.status,
        payload: snapshot.payload ?? updated.payload_ultimo_status ?? null,
        created_by: input.userId,
      })
    }

    await input.store.insertLog({
      cobranca_id: cobranca.id,
      acao: auditAction,
      detalhe: snapshot.ready ? null : 'Cobranca ainda em processamento no Inter.',
      payload: snapshot.payload ?? updated.payload_ultimo_status ?? null,
      usuario_id: input.userId,
    })

    return ok(snapshot.ready ? 200 : 202, updated)
  } catch (error) {
    const message = error instanceof Error ? sanitizeInterError(error.message) : 'Falha desconhecida ao sincronizar no Inter.'
    // O boleto não muda; só anota que o banco não respondeu, para aparecer na tela e na próxima conferência.
    try {
      const agora = new Date().toISOString()
      await input.store.updateCharge(cobranca.id, { ultima_consulta_inter_em: agora, ultima_falha_inter: message, ultima_falha_inter_em: agora })
    } catch { /* a falha já vai para o registro abaixo */ }
    await input.store.insertLog({
      cobranca_id: cobranca.id,
      acao: input.auditAction ?? 'sincronizacao_manual_erro',
      detalhe: message,
      usuario_id: input.userId,
    })
    return fail(message, 502)
  }
}

export async function deleteCobrancaAction(input: {
  role: UserRole
  userId: string
  store: CobrancasStore
  id: string
  motivo?: string | null
  now?: string
}): Promise<ActionResult<{ id: string }>> {
  if (input.role !== 'socio') return fail('Apenas socios podem excluir cobrancas.', 403)

  const cobranca = await input.store.findCobrancaById(input.id)
  if (!cobranca) return fail('Cobranca nao encontrada.', 404)

  if (!DELETABLE_STATUS.has(cobranca.status)) {
    return fail('Esta cobranca nao pode ser excluida fisicamente neste status.', 409)
  }

  if (hasInterEmissionEvidence(cobranca)) {
    return fail('Esta cobranca possui indicios de emissao no Banco Inter. Cancele a cobranca em vez de excluir.', 409)
  }

  const deletedAt = input.now ?? new Date().toISOString()
  const motivo = input.motivo?.trim() || null
  const payload = {
    deleted_at: deletedAt,
    motivo,
    cobranca: {
      id: cobranca.id,
      cliente_id: cobranca.cliente_id,
      cliente_nome: cobranca.cliente?.nome ?? null,
      contrato_id: cobranca.contrato_id,
      processo_id: cobranca.processo_id,
      valor: Number(cobranca.valor),
      data_vencimento: cobranca.data_vencimento,
      descricao: cobranca.descricao,
      parcela_numero: cobranca.parcela_numero,
      parcela_total: cobranca.parcela_total,
      status_anterior: cobranca.status,
      inter_cobranca_id: cobranca.inter_cobranca_id,
      nosso_numero: cobranca.nosso_numero,
      linha_digitavel: cobranca.linha_digitavel,
      codigo_barras: cobranca.codigo_barras,
    },
  }

  await input.store.insertLog({
    cobranca_id: cobranca.id,
    acao: 'exclusao_cobranca',
    detalhe: motivo,
    payload,
    usuario_id: input.userId,
  })

  const deleted = await input.store.deleteCharge(cobranca.id)
  if (!deleted) return fail('Cobranca nao encontrada.', 404)

  return ok(200, { id: cobranca.id })
}

/**
 * Cancela a cobrança. Se já foi emitida no Inter, cancela o boleto/Pix no banco PRIMEIRO; só marca como
 * cancelada aqui se o banco aceitou (senão o boleto continuaria valendo sem ninguém saber). Só sócio.
 */
export async function cancelCobrancaAction(input: {
  role: UserRole
  userId: string
  store: CobrancasStore
  inter: { cancelInterCharge(interCobrancaId: string, motivo?: string): Promise<unknown> }
  id: string
  motivo?: string | null
}): Promise<ActionResult<Cobranca>> {
  if (input.role !== 'socio') return fail('Apenas socios podem cancelar cobrancas.', 403)

  const cobranca = await input.store.findCobrancaById(input.id)
  if (!cobranca) return fail('Cobranca nao encontrada.', 404)
  if (cobranca.status === 'paga') return fail('Cobranca ja paga: nao pode ser cancelada.', 409)
  if (cobranca.status === 'cancelada') return fail('Esta cobranca ja esta cancelada.', 409)

  const motivo = input.motivo?.trim() || null
  let respostaInter: unknown = null
  if (cobranca.inter_cobranca_id) {
    try {
      respostaInter = await input.inter.cancelInterCharge(cobranca.inter_cobranca_id, motivo ?? 'Cancelado pelo PEDV')
    } catch (error) {
      const message = error instanceof Error ? sanitizeInterError(error.message) : 'Falha desconhecida ao cancelar no Inter.'
      await input.store.insertLog({
        cobranca_id: cobranca.id,
        acao: 'erro_cancelamento_inter',
        detalhe: message,
        usuario_id: input.userId,
      })
      return fail(`O Banco Inter nao aceitou o cancelamento: ${message}. A cobranca continua como estava.`, 502)
    }
  }

  const updated = await input.store.updateCharge(cobranca.id, {
    status: 'cancelada',
    ...(cobranca.inter_cobranca_id ? { inter_status: 'cancelada' } : {}),
  })
  if (!updated) return fail('O banco cancelou, mas nao consegui atualizar a cobranca aqui. Use "Atualizar status no Inter".', 500)

  await input.store.insertEvent({
    cobranca_id: cobranca.id,
    tipo: 'cancelamento',
    status_anterior: cobranca.status,
    status_novo: 'cancelada',
    payload: { motivo, inter: respostaInter ?? null },
    created_by: input.userId,
  })
  await input.store.insertLog({
    cobranca_id: cobranca.id,
    acao: 'cancelamento',
    detalhe: motivo,
    payload: { motivo, inter_cobranca_id: cobranca.inter_cobranca_id ?? null },
    usuario_id: input.userId,
  })
  return ok(200, updated)
}

const WEBHOOK_MAX_ITEMS = 50
const WEBHOOK_CONSULTA_MIN_INTERVALO_MS = 20_000

/**
 * Aviso (callback) do Banco Inter. O conteúdo do aviso NUNCA dá baixa: ele só diz "olhe este boleto".
 * A situação real vem da consulta ao Inter feita pelo próprio sistema. Assim, um aviso falso, repetido ou
 * fora de ordem não consegue marcar nada como pago. O Inter manda uma lista de avisos (ou um só).
 */
export async function handleInterWebhookAction(input: {
  store: CobrancasStore
  rawBody: string
  headers: WebhookHeadersLike | Record<string, string | null | undefined>
  inter: Pick<InterGateway, 'getInterCharge'>
  /** Se configurado (INTER_WEBHOOK_SECRET), o aviso precisa trazer o mesmo segredo no cabeçalho x-inter-webhook-secret. */
  secret?: string | null
}): Promise<ActionResult<{ ok: true }>> {
  if (input.secret) {
    const recebido = headerValue(input.headers, 'x-inter-webhook-secret') ?? ''
    if (!safeCompareSecret(recebido, input.secret)) return fail('Nao autorizado.', 401)
  }
  if (Buffer.byteLength(input.rawBody, 'utf8') > WEBHOOK_MAX_BYTES) {
    return fail('Payload excede o limite permitido.', 413)
  }

  let corpo: unknown
  try {
    corpo = input.rawBody ? JSON.parse(input.rawBody) : []
  } catch {
    return fail('Payload JSON invalido.', 400)
  }

  const itens = (Array.isArray(corpo) ? corpo : [corpo])
    .filter((x): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x))
    .slice(0, WEBHOOK_MAX_ITEMS)

  const headerPayload = sanitizeWebhookHeaders(input.headers)

  for (const item of itens) {
    const parsed = await handleInterWebhook(item)
    if (!parsed.interCobrancaId) continue

    // Só interessa boleto que existe e ainda está em aberto; o resto não é gravado nem consultado.
    const cobranca = await input.store.findCobrancaByInterId(parsed.interCobrancaId)
    if (!cobranca) continue

    const eventId = String(
      item.id ?? item.eventId ?? item.codigoNotificacao ??
      createHash('sha256').update(JSON.stringify(item)).digest('hex'),
    )
    const webhookEvent = await input.store.insertWebhookEvent({
      provider: 'inter',
      event_id: eventId,
      inter_cobranca_id: parsed.interCobrancaId,
      tipo: String(item.tipo ?? item.eventType ?? 'cobranca'),
      payload: item,
      headers: headerPayload,
    })
    if (webhookEvent.duplicate) continue

    const ultima = cobranca.ultima_consulta_inter_em ? Date.parse(cobranca.ultima_consulta_inter_em) : 0
    const emAberto = cobranca.status !== 'paga' && cobranca.status !== 'cancelada'
    const recente = Date.now() - ultima < WEBHOOK_CONSULTA_MIN_INTERVALO_MS

    let processingError: string | null = null
    if (emAberto && !recente) {
      const r = await syncInterCobrancaAction({
        role: 'administrativo',
        userId: null,
        store: input.store,
        inter: input.inter,
        id: cobranca.id,
        attempts: 1,
        retryDelayMs: 0,
        auditAction: 'webhook_inter',
        eventType: 'webhook_inter',
      })
      if (!r.ok) processingError = r.error
    }

    await input.store.updateWebhookEvent(webhookEvent.id, {
      cobranca_id: cobranca.id,
      processed_at: new Date().toISOString(),
      ...(processingError ? { processing_error: processingError } : {}),
    })
  }

  // Resposta sempre igual: quem não tem acesso não descobre quais boletos existem.
  return ok(200, { ok: true })
}

export function safeCompareSecret(received: string, expected: string) {
  const left = Buffer.from(received)
  const right = Buffer.from(expected)
  return left.length === right.length && timingSafeEqual(left, right)
}

export function headerValue(headers: WebhookHeadersLike | Record<string, string | null | undefined>, name: string) {
  if ('get' in headers) {
    const getter = headers.get
    if (typeof getter === 'function') return getter.call(headers, name)
  }
  const entry = Object.entries(headers).find(([key]) => key.toLowerCase() === name.toLowerCase())
  const value = entry?.[1]
  return typeof value === 'string' ? value : null
}

export function sanitizeWebhookHeaders(headers: WebhookHeadersLike | Record<string, string | null | undefined>) {
  return {
    'content-type': headerValue(headers, 'content-type'),
    'user-agent': headerValue(headers, 'user-agent'),
    'x-forwarded-for': headerValue(headers, 'x-forwarded-for'),
    'x-real-ip': headerValue(headers, 'x-real-ip'),
  }
}

export { parseDateMonth }
