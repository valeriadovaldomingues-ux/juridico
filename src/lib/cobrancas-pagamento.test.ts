import { describe, expect, it } from 'vitest'
import { avaliarBaixa, extrairPagamento, statusDaSituacaoInter } from './cobrancas-pagamento'

describe('extrairPagamento', () => {
  it('lê o formato do callback do Inter (valorTotalRecebido, origemRecebimento, dataHoraSituacao)', () => {
    const p = extrairPagamento({
      codigoSolicitacao: 'abc', situacao: 'RECEBIDO', dataHoraSituacao: '2026-12-05T14:30:00', valorTotalRecebido: 150.5, origemRecebimento: 'PIX',
    })
    expect(p).toEqual({ situacao: 'RECEBIDO', valorRecebido: 150.5, dataHoraSituacao: '2026-12-05T14:30:00', origem: 'PIX' })
  })

  it('acha os campos também dentro de "cobranca" e aceita número como texto', () => {
    const p = extrairPagamento({ cobranca: { situacao: 'RECEBIDO', valorTotalRecebido: '99.90', origemRecebimento: 'BOLETO', dataHoraSituacao: '2026-12-01' } })
    expect(p.valorRecebido).toBe(99.9)
    expect(p.origem).toBe('BOLETO')
    expect(p.situacao).toBe('RECEBIDO')
  })

  it('não inventa valor nem data quando o banco não informa', () => {
    const p = extrairPagamento({ cobranca: { situacao: 'A_RECEBER' } })
    expect(p).toEqual({ situacao: 'A_RECEBER', valorRecebido: null, dataHoraSituacao: null, origem: null })
  })

  it('ignora origem desconhecida e valor inválido', () => {
    const p = extrairPagamento({ situacao: 'RECEBIDO', origemRecebimento: 'OUTRA', valorTotalRecebido: 'abc' })
    expect(p.origem).toBeNull()
    expect(p.valorRecebido).toBeNull()
  })
})

describe('statusDaSituacaoInter', () => {
  it.each([
    ['A_RECEBER', 'emitida'],
    ['ATRASADO', 'vencida'],
    ['RECEBIDO', 'paga'],
    ['MARCADO_RECEBIDO', 'paga'],
    ['CANCELADO', 'cancelada'],
    ['EXPIRADO', 'vencida'],
    ['EM_PROCESSAMENTO', 'processando'],
    ['PAGO', 'paga'],
    ['liquidado', 'paga'],
    ['CANCELADA', 'cancelada'],
    ['VENCIDO', 'vencida'],
    ['A_RECEBER', 'emitida'],
    ['', 'indefinida'],
    ['ALGO_NOVO', 'indefinida'],
  ])('%s vira %s', (situacao, esperado) => {
    expect(statusDaSituacaoInter(situacao)).toBe(esperado)
  })
})

describe('avaliarBaixa', () => {
  const base = { valor: 200, data_vencimento: '2026-11-10', status: 'vencida' as const, data_pagamento: null, valor_pago: null }

  it('recebido integral: paga, com valor, data e forma do banco', () => {
    const r = avaliarBaixa(base, { situacao: 'RECEBIDO', valorRecebido: 200, dataHoraSituacao: '2026-12-02T10:00:00', origem: 'PIX' })
    expect(r).toMatchObject({ status: 'paga', valor_pago: 200, data_pagamento: '2026-12-02T10:00:00', forma_pagamento: 'PIX', pagamento_parcial: false, pagamento_a_conferir: false })
  })

  it('recebido a menos: NÃO fica paga; registra parcial e o valor recebido', () => {
    const r = avaliarBaixa(base, { situacao: 'RECEBIDO', valorRecebido: 120, dataHoraSituacao: '2026-12-02T10:00:00', origem: 'BOLETO' })
    expect(r.status).toBe('vencida')
    expect(r).toMatchObject({ pagamento_parcial: true, valor_pago: 120, pagamento_a_conferir: true })
  })

  it('recebido sem valor informado: paga, mas sinaliza conferência (não assume o valor do boleto)', () => {
    const r = avaliarBaixa(base, { situacao: 'RECEBIDO', valorRecebido: null, dataHoraSituacao: null, origem: null })
    expect(r.status).toBe('paga')
    expect(r.valor_pago).toBeNull()
    expect(r.data_pagamento).toBeNull()
    expect(r.pagamento_a_conferir).toBe(true)
  })

  it('marcado como recebido no Inter (baixa manual lá): paga, com forma própria e conferência', () => {
    const r = avaliarBaixa(base, { situacao: 'MARCADO_RECEBIDO', valorRecebido: 200, dataHoraSituacao: '2026-12-02', origem: null })
    expect(r).toMatchObject({ status: 'paga', forma_pagamento: 'MARCADO_NO_INTER', pagamento_a_conferir: true })
  })

  it('já paga continua paga, mesmo se uma consulta atrasada disser o contrário', () => {
    const r = avaliarBaixa({ ...base, status: 'paga', valor_pago: 200, data_pagamento: '2026-12-02' }, { situacao: 'A_RECEBER', valorRecebido: null, dataHoraSituacao: null, origem: null })
    expect(r.status).toBe('paga')
  })

  it('boleto em aberto com vencimento passado vira vencida; no prazo fica emitida', () => {
    expect(avaliarBaixa({ ...base, status: 'emitida' }, { situacao: 'A_RECEBER', valorRecebido: null, dataHoraSituacao: null, origem: null }, '2026-12-09').status).toBe('vencida')
    expect(avaliarBaixa({ ...base, status: 'emitida', data_vencimento: '2027-01-10' }, { situacao: 'A_RECEBER', valorRecebido: null, dataHoraSituacao: null, origem: null }, '2026-12-09').status).toBe('emitida')
  })

  it('situação desconhecida não muda o status e pede conferência', () => {
    const r = avaliarBaixa({ ...base, status: 'emitida' }, { situacao: 'ALGO_NOVO', valorRecebido: null, dataHoraSituacao: null, origem: null })
    expect(r.status).toBe('emitida')
    expect(r.pagamento_a_conferir).toBe(true)
  })

  it('cancelado no banco: cancelada, sem tocar em pagamento', () => {
    const r = avaliarBaixa({ ...base, status: 'emitida' }, { situacao: 'CANCELADO', valorRecebido: null, dataHoraSituacao: null, origem: null })
    expect(r.status).toBe('cancelada')
    expect(r.pagamento_parcial).toBe(false)
  })
})
