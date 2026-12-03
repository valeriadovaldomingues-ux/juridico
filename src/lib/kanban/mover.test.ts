import { describe, expect, it } from 'vitest'
import { aplicarOrdens, calcularOrdens, chaveColuna } from './mover'

const col = (...ids: string[]) => ids.map((id, i) => ({ id, ordem: i }))
const ordemFinal = (coluna: { id: string; ordem: number }[], mud: { id: string; ordem: number }[]) =>
  aplicarOrdens(coluna, mud).sort((a, b) => a.ordem - b.ordem).map(c => c.id)

describe('calcularOrdens', () => {
  it('subir: o cartão entra ANTES do alvo', () => {
    const c = col('a', 'b', 'c', 'd')
    expect(ordemFinal(c, calcularOrdens({ cartaoId: 'd', coluna: c, sobreId: 'b' }))).toEqual(['a', 'd', 'b', 'c'])
  })
  it('descer: o cartão entra DEPOIS do alvo', () => {
    const c = col('a', 'b', 'c', 'd')
    expect(ordemFinal(c, calcularOrdens({ cartaoId: 'a', coluna: c, sobreId: 'c' }))).toEqual(['b', 'c', 'a', 'd'])
  })
  it('soltar na área vazia vai para o fim', () => {
    const c = col('a', 'b', 'c')
    expect(ordemFinal(c, calcularOrdens({ cartaoId: 'a', coluna: c, sobreId: null }))).toEqual(['b', 'c', 'a'])
  })
  it('vindo de outra coluna: entra antes do cartão sobre o qual foi solto', () => {
    const destino = col('x', 'y', 'z')
    const mud = calcularOrdens({ cartaoId: 'novo', coluna: destino.concat() , sobreId: 'y' })
    expect(ordemFinal([...destino, { id: 'novo', ordem: 99 }], mud)).toEqual(['x', 'novo', 'y', 'z'])
  })
  it('só devolve o que mudou (soltar no lugar não grava nada)', () => {
    const c = col('a', 'b', 'c')
    expect(calcularOrdens({ cartaoId: 'b', coluna: c, sobreId: 'b' })).toEqual([])
    expect(calcularOrdens({ cartaoId: 'c', coluna: c, sobreId: null })).toEqual([])
  })
  it('ordens iguais (todas 0, comum nos cartões antigos) viram 0..n-1 na ordem da tela', () => {
    const c = ['a', 'b', 'c'].map(id => ({ id, ordem: 0 }))
    const mud = calcularOrdens({ cartaoId: 'c', coluna: c, sobreId: 'a' })
    expect(ordemFinal(c, mud)).toEqual(['c', 'a', 'b'])
    expect(aplicarOrdens(c, mud).map(x => x.ordem).sort()).toEqual([0, 1, 2])
  })
  it('alvo desconhecido: vai para o fim', () => {
    const c = col('a', 'b')
    expect(ordemFinal(c, calcularOrdens({ cartaoId: 'a', coluna: c, sobreId: 'zzz' }))).toEqual(['b', 'a'])
  })
})

describe('chaveColuna', () => {
  it('pessoa, lista do Trello sem dono, ou sem responsável', () => {
    expect(chaveColuna({ responsavel_id: 'u1', trello_list_id: 'l1', trello_list_nome: 'X' })).toBe('u1')
    expect(chaveColuna({ responsavel_id: null, trello_list_id: 'l1', trello_list_nome: 'PRAZOS' })).toBe('__list__l1')
    expect(chaveColuna({ responsavel_id: null })).toBe('__unassigned__')
  })
})
