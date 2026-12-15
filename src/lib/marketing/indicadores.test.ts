import { describe, expect, it } from 'vitest'
import {
  cacPublicitario, cacTotal, custoPorLead, custoPorReuniao, roas, roi, taxaConversao,
} from './indicadores'

// Regra central do módulo: ausência de informação NUNCA vira zero.
// Todo indicador devolve { disponivel: true, valor, denominador } ou { disponivel: false, motivo }.

describe('custoPorLead = investimento ÷ leads', () => {
  it('calcula e informa o denominador', () => {
    const r = custoPorLead(1000, 20)
    expect(r).toMatchObject({ disponivel: true, valor: 50, denominador: { rotulo: 'leads', valor: 20 } })
  })
  it('investimento não informado → indisponível (não é zero)', () => {
    const r = custoPorLead(null, 20)
    expect(r.disponivel).toBe(false)
    if (!r.disponivel) expect(r.motivo).toMatch(/investimento não informado/i)
  })
  it('leads não informados → indisponível', () => {
    const r = custoPorLead(1000, null)
    expect(r.disponivel).toBe(false)
    if (!r.disponivel) expect(r.motivo).toMatch(/leads não informados/i)
  })
  it('zero leads → indisponível (denominador zero), sem dividir por zero', () => {
    const r = custoPorLead(1000, 0)
    expect(r.disponivel).toBe(false)
    if (!r.disponivel) expect(r.motivo).toMatch(/denominador zero/i)
  })
  it('investimento zero informado com leads → custo 0 é um resultado válido', () => {
    expect(custoPorLead(0, 10)).toMatchObject({ disponivel: true, valor: 0 })
  })
  it('valores negativos ou NaN são tratados como dado inválido', () => {
    expect(custoPorLead(-5, 10).disponivel).toBe(false)
    expect(custoPorLead(100, Number.NaN).disponivel).toBe(false)
  })
})

describe('custoPorReuniao = investimento ÷ reuniões', () => {
  it('calcula', () => {
    expect(custoPorReuniao(900, 3)).toMatchObject({ disponivel: true, valor: 300, denominador: { rotulo: 'reuniões', valor: 3 } })
  })
  it('zero reuniões → indisponível', () => {
    expect(custoPorReuniao(900, 0).disponivel).toBe(false)
  })
})

describe('CAC publicitário = investimento publicitário ÷ clientes adquiridos', () => {
  it('calcula', () => {
    expect(cacPublicitario(3000, 2)).toMatchObject({ disponivel: true, valor: 1500, denominador: { rotulo: 'clientes adquiridos', valor: 2 } })
  })
  it('nenhum cliente adquirido → indisponível', () => {
    expect(cacPublicitario(3000, 0).disponivel).toBe(false)
  })
})

describe('CAC total = custos de aquisição disponíveis ÷ clientes adquiridos', () => {
  it('soma os custos informados e marca como parcial quando falta algum', () => {
    const r = cacTotal([{ nome: 'anúncios', valor: 3000 }, { nome: 'agência', valor: null }], 3)
    expect(r).toMatchObject({ disponivel: true, valor: 1000, parcial: true })
    if (r.disponivel) expect(r.custosAusentes).toEqual(['agência'])
  })
  it('todos informados → não parcial', () => {
    const r = cacTotal([{ nome: 'anúncios', valor: 3000 }, { nome: 'agência', valor: 1500 }], 3)
    expect(r).toMatchObject({ disponivel: true, valor: 1500, parcial: false })
  })
  it('nenhum custo informado → indisponível', () => {
    expect(cacTotal([{ nome: 'anúncios', valor: null }], 3).disponivel).toBe(false)
    expect(cacTotal([], 3).disponivel).toBe(false)
  })
})

describe('taxa de conversão = contratos fechados ÷ oportunidades consideradas', () => {
  it('devolve percentual e deixa claro o denominador', () => {
    const r = taxaConversao(2, 8, 'leads qualificados')
    expect(r).toMatchObject({ disponivel: true, valor: 25, denominador: { rotulo: 'leads qualificados', valor: 8 } })
  })
  it('sem oportunidades → indisponível', () => {
    expect(taxaConversao(0, 0, 'leads').disponivel).toBe(false)
  })
  it('contratos não informados → indisponível', () => {
    expect(taxaConversao(null, 8, 'leads').disponivel).toBe(false)
  })
  it('contratos maiores que o denominador → dado inconsistente, não calcula', () => {
    const r = taxaConversao(9, 8, 'leads')
    expect(r.disponivel).toBe(false)
    if (!r.disponivel) expect(r.motivo).toMatch(/inconsistente/i)
  })
})

describe('ROAS = receita atribuída ÷ investimento publicitário', () => {
  it('calcula (3,0x)', () => {
    expect(roas(9000, 3000)).toMatchObject({ disponivel: true, valor: 3 })
  })
  it('receita não informada → indisponível, não 0x', () => {
    expect(roas(null, 3000).disponivel).toBe(false)
  })
  it('investimento zero → indisponível', () => {
    expect(roas(9000, 0).disponivel).toBe(false)
  })
  it('receita zero informada → 0x é resultado real', () => {
    expect(roas(0, 3000)).toMatchObject({ disponivel: true, valor: 0 })
  })
})

describe('ROI = (receita − custo) ÷ custo', () => {
  it('calcula em percentual', () => {
    expect(roi(9000, 3000)).toMatchObject({ disponivel: true, valor: 200 })
  })
  it('prejuízo dá ROI negativo', () => {
    expect(roi(1500, 3000)).toMatchObject({ disponivel: true, valor: -50 })
  })
  it('custo zero ou ausente → indisponível', () => {
    expect(roi(9000, 0).disponivel).toBe(false)
    expect(roi(9000, null).disponivel).toBe(false)
  })
})
