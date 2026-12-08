import { describe, expect, it } from 'vitest'
import { guardarLista, lerUltimaLista, marcarAberto, retomarAberto } from './ultima-lista'

const memoria = () => {
  const m = new Map<string, string>()
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v) }, removeItem: (k: string) => { m.delete(k) } }
}

describe('última lista de processos', () => {
  it('volta para a lista com a mesma pesquisa', () => {
    const s = memoria()
    guardarLista(s, 'nome=RTI+LTDA&status=ativo')
    expect(lerUltimaLista(s)).toBe('/processos?nome=RTI+LTDA&status=ativo')
  })
  it('sem pesquisa anterior, volta para a lista simples', () => {
    expect(lerUltimaLista(memoria())).toBe('/processos')
    expect(lerUltimaLista(null)).toBe('/processos')
  })
  it('lista sem filtro substitui a pesquisa antiga', () => {
    const s = memoria()
    guardarLista(s, 'q=rti')
    guardarLista(s, '')
    expect(lerUltimaLista(s)).toBe('/processos')
  })
  it('nunca devolve endereço de fora da lista de processos', () => {
    const s = memoria()
    s.setItem('processos:ultima-lista', 'https://malicioso.example')
    expect(lerUltimaLista(s)).toBe('/processos')
  })
  it('devolve o processo aberto uma única vez, só na mesma lista', () => {
    const s = memoria()
    guardarLista(s, 'q=rti')
    marcarAberto(s, 'p1')
    expect(retomarAberto(s, 'q=outra')).toBeNull()
    marcarAberto(s, 'p1')
    guardarLista(s, 'q=rti')
    expect(retomarAberto(s, 'q=rti')).toBe('p1')
    expect(retomarAberto(s, 'q=rti')).toBeNull()
  })
})
