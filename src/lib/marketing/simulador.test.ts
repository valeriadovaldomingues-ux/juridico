import { describe, expect, it } from 'vitest'
import { simularOrcamento, AVISO_SIMULACAO, type CampanhaHistorica } from './simulador'

const c = (p: Partial<CampanhaHistorica> = {}): CampanhaHistorica =>
  ({ investimento: 1000, leads: 50, contratos: null, receita_gerada: null, ...p })

describe('simulador de orçamento (cenário hipotético, nunca previsão)', () => {
  it('valor zero, negativo ou inválido → indisponível', () => {
    for (const v of [0, -5, Number.NaN, Infinity]) expect(simularOrcamento(v, [c(), c()]).disponivel).toBe(false)
  })
  it('menos de 2 campanhas com investimento e leads informados → indisponível, com motivo', () => {
    const r = simularOrcamento(1000, [c()])
    expect(r.disponivel).toBe(false)
    expect(!r.disponivel && r.motivo).toMatch(/2 campanhas/)
  })
  it('campanhas sem leads informados não entram na base e a base é declarada', () => {
    const r = simularOrcamento(1000, [c(), c({ investimento: 1000, leads: 40 }), c({ leads: null })])
    expect(r.disponivel).toBe(true)
    expect(r.disponivel && r.base).toEqual({ consideradas: 2, total: 3 })
  })
  it('investimento não informado também fica fora da base', () => {
    const r = simularOrcamento(1000, [c(), c({ leads: 40 }), c({ investimento: null })])
    expect(r.disponivel && r.base.consideradas).toBe(2)
  })
  it('estimativa central usa custo por lead observado (soma ÷ soma)', () => {
    const r = simularOrcamento(4500, [c({ investimento: 1000, leads: 50 }), c({ investimento: 1000, leads: 40 })])
    expect(r.disponivel && r.leads.central).toBeCloseTo(4500 / (2000 / 90), 5)
  })
  it('faixa vem dos extremos reais das campanhas observadas', () => {
    const r = simularOrcamento(1000, [c({ investimento: 1000, leads: 50 }), c({ investimento: 1000, leads: 40 })])
    // custo por lead: 20 e 25 → 1000/25 = 40 até 1000/20 = 50
    expect(r.disponivel && r.leads.minimo).toBeCloseTo(40, 5)
    expect(r.disponivel && r.leads.maximo).toBeCloseTo(50, 5)
  })
  it('volume total de leads muito baixo → indisponível (amostra insuficiente)', () => {
    const r = simularOrcamento(1000, [c({ leads: 3 }), c({ leads: 4 })])
    expect(r.disponivel).toBe(false)
    expect(!r.disponivel && r.motivo).toMatch(/leads/)
  })
  it('sem contratos informados → não estima contratos nem receita (null, com motivo)', () => {
    const r = simularOrcamento(1000, [c(), c()])
    expect(r.disponivel && r.contratos).toBeNull()
    expect(r.disponivel && r.receita).toBeNull()
    expect(r.disponivel && r.premissas.join(' ')).toMatch(/contratos/i)
  })
  it('com contratos informados estima contratos pela conversão observada', () => {
    const r = simularOrcamento(1000, [c({ leads: 50, contratos: 5 }), c({ leads: 50, contratos: 5 })])
    // conversão 10%; leads centrais 1000/(2000/100)=50 → 5 contratos
    expect(r.disponivel && r.contratos?.central).toBeCloseTo(5, 5)
  })
  it('receita só é estimada se houver receita informada em campanhas com contratos', () => {
    const r = simularOrcamento(1000, [c({ leads: 50, contratos: 5, receita_gerada: 10000 }), c({ leads: 50, contratos: 5, receita_gerada: 10000 })])
    expect(r.disponivel && r.receita?.central).toBeCloseTo(5 * 2000, 5)
  })
  it('contratos = 0 informado é dado real (conversão 0), não ausência', () => {
    const r = simularOrcamento(1000, [c({ contratos: 0 }), c({ contratos: 0 })])
    expect(r.disponivel && r.contratos?.central).toBe(0)
  })
  it('todo resultado carrega o aviso e as premissas; nunca devolve NaN', () => {
    const r = simularOrcamento(1234.56, [c(), c({ leads: 33 })])
    expect(r.disponivel && r.aviso).toBe(AVISO_SIMULACAO)
    expect(AVISO_SIMULACAO).toMatch(/não é previsão/i)
    expect(JSON.stringify(r)).not.toMatch(/NaN|Infinity/)
    expect(r.disponivel && r.premissas.length).toBeGreaterThan(0)
  })
})
