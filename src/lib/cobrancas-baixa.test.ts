import { describe, expect, it, vi } from 'vitest'
import type { Cobranca } from '../types/cobrancas'
import { handleInterWebhookAction, syncInterCobrancaAction } from './cobrancas-workflow'

const HOJE = new Date().toISOString().slice(0, 10)
const diaMais = (dias: number) => new Date(Date.now() + dias * 86_400_000).toISOString().slice(0, 10)

function boleto(extra: Partial<Cobranca> = {}): Cobranca {
  return {
    id: 'cb1', cliente_id: 'cl1', contrato_id: null, processo_id: null, valor: 200, data_vencimento: diaMais(-20),
    descricao: 'Honorários', parcela_numero: 1, parcela_total: 1, status: 'vencida', inter_status: 'ATRASADO',
    inter_cobranca_id: 'inter-1', nosso_numero: null, linha_digitavel: null, codigo_barras: null, pix_qrcode: null,
    pix_copia_cola: null, boleto_pdf_url: null, data_pagamento: null, valor_pago: null, payload_criacao: null,
    payload_ultimo_status: null, erro_emissao: null, idempotency_key: 'k', created_by: null,
    created_at: '2026-11-01T00:00:00Z', updated_at: '2026-11-01T00:00:00Z', tipo_caso: null, percentual_exito: null,
    ...extra,
  } as Cobranca
}

function loja(inicial: Cobranca) {
  let atual = inicial
  const patches: Array<Record<string, unknown>> = []
  const eventosWebhook: Array<Record<string, unknown>> = []
  const store = {
    findCobrancaById: vi.fn(async () => atual),
    findCobrancaByInterId: vi.fn(async (id: string) => (id === atual.inter_cobranca_id ? atual : null)),
    updateCharge: vi.fn(async (_id: string, patch: Record<string, unknown>) => { patches.push(patch); atual = { ...atual, ...patch } as Cobranca; return atual }),
    insertEvent: vi.fn(async () => undefined),
    insertLog: vi.fn(async () => undefined),
    insertWebhookEvent: vi.fn(async (row: Record<string, unknown>) => { eventosWebhook.push(row); return { id: `w${eventosWebhook.length}`, duplicate: false } }),
    updateWebhookEvent: vi.fn(async () => undefined),
  }
  return { store: store as never, patches, eventosWebhook, mocks: store, atual: () => atual }
}

const resposta = (cobranca: Record<string, unknown>) => ({ cobranca: { codigoSolicitacao: 'inter-1', ...cobranca } })
const sync = (l: ReturnType<typeof loja>, payload: Record<string, unknown> | Error) =>
  syncInterCobrancaAction({
    role: 'socio', userId: 'u1', store: l.store, id: 'cb1',
    inter: { getInterCharge: async () => { if (payload instanceof Error) throw payload; return payload } },
    attempts: 1, retryDelayMs: 0,
  })

describe('baixa do boleto pela consulta ao Inter', () => {
  it('pagamento integral: paga, com o valor, a data e a forma que o banco informou', async () => {
    const l = loja(boleto())
    const r = await sync(l, resposta({ situacao: 'RECEBIDO', valorTotalRecebido: 200, dataHoraSituacao: '2026-12-05T14:30:00', origemRecebimento: 'PIX' }))
    expect(r.ok).toBe(true)
    expect(l.patches[0]).toMatchObject({ status: 'paga', valor_pago: 200, data_pagamento: '2026-12-05T14:30:00', forma_pagamento: 'PIX', pagamento_parcial: false, pagamento_a_conferir: false })
  })

  it('pagou a menos: NÃO fica paga; guarda o valor recebido e marca parcial', async () => {
    const l = loja(boleto())
    await sync(l, resposta({ situacao: 'RECEBIDO', valorTotalRecebido: 120, dataHoraSituacao: '2026-12-05T14:30:00', origemRecebimento: 'BOLETO' }))
    expect(l.patches[0]).toMatchObject({ status: 'vencida', valor_pago: 120, pagamento_parcial: true, pagamento_a_conferir: true })
  })

  it('banco diz recebido mas não informa valor nem data: paga, sem inventar nada, e pede conferência', async () => {
    const l = loja(boleto())
    await sync(l, resposta({ situacao: 'RECEBIDO' }))
    const p = l.patches[0]
    expect(p.status).toBe('paga')
    expect(p.valor_pago).toBeNull()
    expect(p.data_pagamento).toBeNull()
    expect(p.pagamento_a_conferir).toBe(true)
  })

  it('baixa manual dentro do Inter: paga, forma própria e conferência', async () => {
    const l = loja(boleto())
    await sync(l, resposta({ situacao: 'MARCADO_RECEBIDO', valorTotalRecebido: 200, dataHoraSituacao: '2026-12-05' }))
    expect(l.patches[0]).toMatchObject({ status: 'paga', forma_pagamento: 'MARCADO_NO_INTER', pagamento_a_conferir: true })
  })

  it('boleto vencido e não pago continua vencido', async () => {
    const l = loja(boleto({ status: 'emitida' }))
    await sync(l, resposta({ situacao: 'ATRASADO' }))
    expect(l.patches[0].status).toBe('vencida')
    expect(l.patches[0].pagamento_a_conferir).toBeUndefined()
  })

  it('boleto no prazo continua emitido', async () => {
    const l = loja(boleto({ status: 'emitida', data_vencimento: diaMais(15) }))
    await sync(l, resposta({ situacao: 'A_RECEBER' }))
    expect(l.patches[0].status).toBe('emitida')
  })

  it('já paga: uma consulta repetida não mexe nos dados do pagamento nem apaga a conferência', async () => {
    const l = loja(boleto({ status: 'paga', valor_pago: null, data_pagamento: null, pagamento_a_conferir: true }))
    await sync(l, resposta({ situacao: 'RECEBIDO', valorTotalRecebido: 200, dataHoraSituacao: '2026-12-09T10:00:00' }))
    const p = l.patches[0]
    expect(p.status).toBe('paga')
    expect(p).not.toHaveProperty('valor_pago')
    expect(p).not.toHaveProperty('data_pagamento')
    expect(p).not.toHaveProperty('pagamento_a_conferir')
  })

  it('anota o horário da consulta e limpa a falha anterior', async () => {
    const l = loja(boleto({ ultima_falha_inter: 'timeout' }))
    await sync(l, resposta({ situacao: 'ATRASADO' }))
    expect(typeof l.patches[0].ultima_consulta_inter_em).toBe('string')
    expect(l.patches[0].ultima_falha_inter).toBeNull()
  })

  it('banco fora do ar: o boleto não muda e a falha fica registrada', async () => {
    const l = loja(boleto())
    const r = await sync(l, new Error('Inter indisponível'))
    expect(r.ok).toBe(false)
    expect(l.patches).toHaveLength(1)
    expect(l.patches[0]).not.toHaveProperty('status')
    expect(String(l.patches[0].ultima_falha_inter)).toMatch(/indispon/i)
    expect(typeof l.patches[0].ultima_falha_inter_em).toBe('string')
  })
})

describe('aviso (webhook) do Inter: não confia no conteúdo, só dispara a consulta', () => {
  const pedido = (l: ReturnType<typeof loja>, corpo: unknown, consulta = vi.fn(async () => resposta({ situacao: 'RECEBIDO', valorTotalRecebido: 200, dataHoraSituacao: '2026-12-05T14:30:00', origemRecebimento: 'PIX' }))) => ({
    resultado: handleInterWebhookAction({ store: l.store, rawBody: JSON.stringify(corpo), headers: {}, inter: { getInterCharge: consulta } as never }),
    consulta,
  })

  it('aceita a lista de avisos do Inter e dá baixa com o que o banco responde na consulta', async () => {
    const l = loja(boleto())
    const { resultado, consulta } = pedido(l, [{ codigoSolicitacao: 'inter-1', situacao: 'RECEBIDO', valorTotalRecebido: 1 }])
    const r = await resultado
    expect(r.ok).toBe(true)
    expect(consulta).toHaveBeenCalledWith('inter-1')
    // o valor 1 do aviso é ignorado: vale o que o banco devolveu na consulta
    expect(l.atual()).toMatchObject({ status: 'paga', valor_pago: 200 })
  })

  it('aviso falso (boleto que não existe) não consulta o banco nem grava nada', async () => {
    const l = loja(boleto())
    const { resultado, consulta } = pedido(l, [{ codigoSolicitacao: 'nao-existe', situacao: 'RECEBIDO' }])
    const r = await resultado
    expect(r.ok).toBe(true)
    expect(consulta).not.toHaveBeenCalled()
    expect(l.eventosWebhook).toHaveLength(0)
    expect(l.patches).toHaveLength(0)
  })

  it('aviso de pagamento não dá baixa sozinho: se a consulta diz que não foi pago, continua vencido', async () => {
    const l = loja(boleto())
    const { resultado } = pedido(l, { codigoSolicitacao: 'inter-1', situacao: 'RECEBIDO', valorTotalRecebido: 200 }, vi.fn(async () => resposta({ situacao: 'ATRASADO' })))
    await resultado
    expect(l.atual().status).toBe('vencida')
  })

  it('boleto já pago ou cancelado não gera nova consulta', async () => {
    const l = loja(boleto({ status: 'paga' }))
    const { resultado, consulta } = pedido(l, [{ codigoSolicitacao: 'inter-1', situacao: 'RECEBIDO' }])
    await resultado
    expect(consulta).not.toHaveBeenCalled()
  })

  it('consulta feita há poucos segundos não se repete (proteção contra enxurrada de avisos)', async () => {
    const l = loja(boleto({ ultima_consulta_inter_em: new Date().toISOString() }))
    const { resultado, consulta } = pedido(l, [{ codigoSolicitacao: 'inter-1', situacao: 'RECEBIDO' }])
    await resultado
    expect(consulta).not.toHaveBeenCalled()
  })

  it('processa no máximo 50 avisos por chamada', async () => {
    const l = loja(boleto())
    const lista = Array.from({ length: 80 }, (_, i) => ({ codigoSolicitacao: `x${i}` }))
    const r = await pedido(l, lista).resultado
    expect(r.ok).toBe(true)
    expect(l.mocks.findCobrancaByInterId.mock.calls.length).toBeLessThanOrEqual(50)
  })

  it('falha na consulta também conta para a trava: avisos repetidos não martelam o banco', async () => {
    const l = loja(boleto())
    const consulta = vi.fn(async () => { throw new Error('Inter indisponível') })
    await pedido(l, [{ codigoSolicitacao: 'inter-1' }], consulta as never).resultado
    await pedido(l, [{ codigoSolicitacao: 'inter-1', id: 'outro' }], consulta as never).resultado
    expect(consulta).toHaveBeenCalledTimes(1)
  })

  it('a resposta é sempre a mesma: não revela se o boleto existe', async () => {
    const l = loja(boleto())
    const existe = await pedido(l, [{ codigoSolicitacao: 'inter-1' }]).resultado
    const naoExiste = await pedido(l, [{ codigoSolicitacao: 'nao-existe' }]).resultado
    expect(existe).toEqual(naoExiste)
  })

  it('com segredo configurado, aviso sem o segredo é recusado antes de tocar no banco', async () => {
    const l = loja(boleto())
    const consulta = vi.fn()
    const r = await handleInterWebhookAction({ store: l.store, rawBody: JSON.stringify([{ codigoSolicitacao: 'inter-1' }]), headers: {}, secret: 'segredo', inter: { getInterCharge: consulta } as never })
    expect(r).toMatchObject({ ok: false, status: 401 })
    expect(l.mocks.findCobrancaByInterId).not.toHaveBeenCalled()
    expect(consulta).not.toHaveBeenCalled()
  })

  it('com segredo configurado, aceita o segredo enviado no cabeçalho', async () => {
    const l = loja(boleto())
    const consulta = vi.fn(async () => resposta({ situacao: 'ATRASADO' }))
    const r = await handleInterWebhookAction({ store: l.store, rawBody: JSON.stringify([{ codigoSolicitacao: 'inter-1' }]), headers: { 'x-inter-webhook-secret': 'segredo' }, secret: 'segredo', inter: { getInterCharge: consulta } as never })
    expect(r.ok).toBe(true)
    expect(consulta).toHaveBeenCalledTimes(1)
  })

  it('corpo acima do limite é recusado e JSON inválido dá 400', async () => {
    const l = loja(boleto())
    const grande = await handleInterWebhookAction({ store: l.store, rawBody: 'x'.repeat(300 * 1024), headers: {}, inter: { getInterCharge: vi.fn() } as never })
    expect(grande).toMatchObject({ ok: false, status: 413 })
    const ruim = await handleInterWebhookAction({ store: l.store, rawBody: '{nao é json', headers: {}, inter: { getInterCharge: vi.fn() } as never })
    expect(ruim).toMatchObject({ ok: false, status: 400 })
  })
})

void HOJE
