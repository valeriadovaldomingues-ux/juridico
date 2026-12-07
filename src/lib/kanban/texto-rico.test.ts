import { describe, expect, it } from 'vitest'
import { partesDoTexto } from './texto-rico'

describe('texto do cartão (formatação do Trello)', () => {
  it('reconhece negrito', () => {
    expect(partesDoTexto('**Número CNJ:** 123')).toEqual([{ tipo: 'forte', texto: 'Número CNJ:' }, { tipo: 'texto', texto: ' 123' }])
  })
  it('vira link o endereço solto e o [nome](endereço), sem engolir o ponto final', () => {
    expect(partesDoTexto('Ver https://pje.jus.br/x.')).toEqual([
      { tipo: 'texto', texto: 'Ver ' }, { tipo: 'link', texto: 'https://pje.jus.br/x', href: 'https://pje.jus.br/x' }, { tipo: 'texto', texto: '.' },
    ])
    expect(partesDoTexto('[inteiro teor](https://a.com/b)')).toEqual([{ tipo: 'link', texto: 'inteiro teor', href: 'https://a.com/b' }])
  })
  it('nunca cria link que não seja http', () => {
    expect(partesDoTexto('[clique](javascript:alert(1))').some(p => p.tipo === 'link')).toBe(false)
  })
  it('texto comum fica como está', () => {
    expect(partesDoTexto('linha 1\nlinha 2')).toEqual([{ tipo: 'texto', texto: 'linha 1\nlinha 2' }])
  })
})
