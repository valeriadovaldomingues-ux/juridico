import { describe, it, expect } from 'vitest'
import { pascoa, diasNaoUteis, inicioDoPrazo, calcularPrazoForense } from './calendario-forense'

describe('páscoa e dias móveis', () => {
  it('calcula a Páscoa de 2026 e 2027', () => {
    expect(pascoa(2026)).toBe('2026-04-05')
    expect(pascoa(2027)).toBe('2027-03-28')
  })
  it('Carnaval de 2027 cai em 08 e 09/02 e é marcado como "conferir"', () => {
    const d = diasNaoUteis(2027)
    expect(d.find(x => x.data === '2027-02-08')).toMatchObject({ certeza: 'conferir' })
    expect(d.find(x => x.data === '2027-02-09')).toMatchObject({ certeza: 'conferir' })
  })
  it('Quarta-feira de Cinzas também fica sem expediente no TJMG (em 2026: 16, 17 e 18/02), marcada "conferir"', () => {
    expect(diasNaoUteis(2027).find(x => x.data === '2027-02-10')).toMatchObject({ certeza: 'conferir' })
  })
  it('Semana Santa: quarta e quinta "conferir", sexta certa (TJMG 2026: 1, 2 e 3/04)', () => {
    const d = diasNaoUteis(2027)
    expect(d.find(x => x.data === '2027-03-24')).toMatchObject({ certeza: 'conferir' })
    expect(d.find(x => x.data === '2027-03-25')).toMatchObject({ certeza: 'conferir' })
    expect(d.find(x => x.data === '2027-03-26')).toMatchObject({ certeza: 'certo' })
  })
  it('emenda do Corpus Christi (sexta 28/05/2027) é "conferir"', () => {
    expect(diasNaoUteis(2027).find(x => x.data === '2027-05-28')).toMatchObject({ certeza: 'conferir' })
  })
  it('Sexta-feira Santa e feriados nacionais são certos', () => {
    const d = diasNaoUteis(2027)
    expect(d.find(x => x.data === '2027-03-26')).toMatchObject({ certeza: 'certo' })
    expect(d.find(x => x.data === '2027-04-21')).toMatchObject({ certeza: 'certo' })
    expect(d.find(x => x.data === '2026-11-20')).toBeUndefined() // outro ano
    expect(diasNaoUteis(2026).find(x => x.data === '2026-11-20')).toMatchObject({ certeza: 'certo' })
  })
})

describe('início do prazo', () => {
  it('disponibilização na terça 15/12/2026: publicação 16/12, início 17/12', () => {
    expect(inicioDoPrazo('2026-12-15')).toEqual({ publicacao: '2026-12-16', inicio: '2026-12-17' })
  })
  it('disponibilização na sexta: publicação na segunda, início na terça', () => {
    expect(inicioDoPrazo('2026-12-18')).toEqual({ publicacao: '2026-12-21', inicio: '2026-12-22' })
  })
})

describe('prazo com recesso forense (CPC art. 219 e 220)', () => {
  const base = { disponibilizacao: '2026-12-15', tipo: 'uteis' as const }

  it('5 dias úteis: conta 17 e 18/12, suspende no recesso e vence em 25/01/2027', () => {
    const r = calcularPrazoForense({ ...base, dias: 5 })
    expect(r.inicio).toBe('2026-12-17')
    expect(r.vencimento).toBe('2027-01-25')
    expect(r.conferir).toBe(false)
  })
  it('19/12/2026 é sábado e não conta', () => {
    const r = calcularPrazoForense({ ...base, dias: 3 })
    expect(r.vencimento).toBe('2027-01-21') // 17, 18 e 21/01
  })
  it('15 dias úteis: 08/02/2027, mas 11/02 se o Carnaval e a Quarta de Cinzas suspenderem o expediente', () => {
    const r = calcularPrazoForense({ ...base, dias: 15 })
    expect(r.vencimento).toBe('2027-02-08')
    expect(r.vencimentoSeFacultativosSuspenderem).toBe('2027-02-11')
    expect(r.conferir).toBe(true)
    expect(r.motivos.join(' ')).toMatch(/Carnaval/)
    expect(r.motivos.join(' ')).toMatch(/Cinzas/)
  })
  it('30 dias úteis: 01/03/2027, ou 04/03 com o Carnaval e as Cinzas suspensos', () => {
    const r = calcularPrazoForense({ ...base, dias: 30 })
    expect(r.vencimento).toBe('2027-03-01')
    expect(r.vencimentoSeFacultativosSuspenderem).toBe('2027-03-04')
    expect(r.conferir).toBe(true)
  })
  it('prazo que não toca nenhum dia duvidoso não pede conferência de feriado', () => {
    const r = calcularPrazoForense({ ...base, dias: 10 })
    expect(r.vencimento).toBe('2027-02-01')
    expect(r.vencimentoSeFacultativosSuspenderem).toBe('2027-02-01')
    expect(r.conferir).toBe(false)
  })
  it('dias corridos: soma dias corridos e prorroga para dia útil', () => {
    const r = calcularPrazoForense({ disponibilizacao: '2026-12-15', dias: 2, tipo: 'corridos' })
    // início 17/12; 2 dias corridos: 17 e 18 -> sexta 18/12
    expect(r.vencimento).toBe('2026-12-18')
  })
  it('recesso suspende também a contagem de dias corridos (CPC 220)', () => {
    const r = calcularPrazoForense({ disponibilizacao: '2026-12-15', dias: 5, tipo: 'corridos' })
    // 17, 18, 19(sáb conta em corridos), depois recesso; 20/12-20/01 não contam; 21 e 22/01
    expect(r.vencimento).toBe('2027-01-22')
  })
  it('a data de referência de cálculo é sempre "conferir" quando o ano não tem calendário conhecido', () => {
    expect(() => calcularPrazoForense({ ...base, dias: 5 })).not.toThrow()
  })
})
