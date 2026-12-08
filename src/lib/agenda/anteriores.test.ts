import { describe, expect, it } from 'vitest'
import { ehAnterior, separarAnteriores } from './anteriores'

const HOJE = '2026-12-08'
const item = (id: string, data_inicio: string, status = 'pendente', extra: { data_fim?: string; prazo_final?: string } = {}) =>
  ({ id, data_inicio, status, ...extra })
const filtros = { mostrar: false, busca: '', processo: '', de: '', ate: '', status: 'pendente' }

describe('ehAnterior', () => {
  it('é anterior o que acabou antes de hoje', () => {
    expect(ehAnterior(item('a', '2026-12-07'), HOJE)).toBe(true)
    expect(ehAnterior(item('b', '2026-12-08'), HOJE)).toBe(false)
  })
  it('compromisso que ainda não terminou ou com prazo final por vencer continua na lista', () => {
    expect(ehAnterior(item('a', '2026-12-01', 'pendente', { data_fim: '2026-12-10' }), HOJE)).toBe(false)
    expect(ehAnterior(item('b', '2026-12-01', 'pendente', { prazo_final: '2026-12-08' }), HOJE)).toBe(false)
  })
})

describe('separarAnteriores', () => {
  const itens = [item('velho', '2026-11-01'), item('feito', '2026-11-02', 'concluido'), item('hoje', '2026-12-08'), item('futuro', '2026-12-18')]

  it('por padrão mostra de hoje em diante e conta o que escondeu, separando o que está sem baixa', () => {
    const r = separarAnteriores(itens, HOJE, { ...filtros, status: 'todos' })
    expect(r.visiveis.map(i => i.id)).toEqual(['hoje', 'futuro'])
    expect(r).toMatchObject({ anteriores: 2, semBaixa: 1 })
  })
  it('o botão "mostrar" traz tudo de volta e a contagem continua', () => {
    const r = separarAnteriores(itens, HOJE, { ...filtros, mostrar: true })
    expect(r.visiveis).toHaveLength(4)
    expect(r.anteriores).toBe(2)
  })
  it.each([
    ['uma busca', { busca: 'natanael' }],
    ['um processo', { processo: 'id' }],
    ['uma data inicial', { de: '2026-01-01' }],
    ['uma data final', { ate: '2026-12-31' }],
    ['os concluídos', { status: 'concluido' }],
    ['os cancelados', { status: 'cancelado' }],
  ])('quem pede %s está procurando: nada é escondido', (_, pedido) => {
    const r = separarAnteriores(itens, HOJE, { ...filtros, ...pedido })
    expect(r.visiveis).toHaveLength(4)
    expect(r.anteriores).toBe(0)
  })
})
