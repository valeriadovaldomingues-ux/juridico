import { describe, expect, it } from 'vitest'
import { formatarDataISO, lerInteiro, lerValorBR, mesAtual } from './formato'

describe('leitura de números digitados', () => {
  it('vazio não vira zero', () => {
    expect(lerValorBR('')).toBeNull()
    expect(lerInteiro('  ')).toBeNull()
  })
  it('zero digitado é zero', () => {
    expect(lerValorBR('0')).toBe(0)
    expect(lerInteiro('0')).toBe(0)
  })
  it('valor à brasileira', () => {
    expect(lerValorBR('1.500,50')).toBe(1500.5)
    expect(lerValorBR('R$ 2.000')).toBe(2000)
    expect(lerValorBR('1500.50')).toBe(1500.5)
  })
  it('texto inválido vira NaN (a tela recusa), nunca 0', () => {
    expect(lerValorBR('abc')).toBeNaN()
    expect(lerInteiro('12,5')).toBeNaN()
    expect(lerInteiro('-3')).toBeNaN()
  })
})

describe('datas', () => {
  it('ISO → dd/mm/aaaa sem deslocar o dia', () => expect(formatarDataISO('2026-12-01')).toBe('01/12/2026'))
  it('ausente → traço', () => expect(formatarDataISO(null)).toBe('—'))
  it('mês atual no fuso de São Paulo: 1º dia do mês', () => {
    expect(mesAtual(new Date('2026-12-31T23:30:00-03:00'))).toBe('2026-12-01')
    expect(mesAtual(new Date('2027-01-01T01:00:00Z'))).toBe('2026-12-01') // ainda 31/12 22h em SP
  })
})
