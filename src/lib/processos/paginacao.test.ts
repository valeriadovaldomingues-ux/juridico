import { describe, expect, it } from 'vitest'
import { POR_PAGINA, hrefPagina, paginaPedida, resumoPagina } from './paginacao'

describe('paginaPedida', () => {
  it('aceita número inteiro a partir de 1', () => {
    expect(paginaPedida('3')).toBe(3)
  })

  it.each([undefined, '', '0', '-2', 'abc', '1.5'])('usa a primeira página quando vem %j', (valor) => {
    expect(paginaPedida(valor)).toBe(1)
  })
})

describe('resumoPagina', () => {
  it('diz quais linhas a primeira página mostra e quantas páginas há', () => {
    expect(resumoPagina(3854, 1)).toEqual({ paginas: 39, de: 1, ate: 100 })
  })

  it('a última página vai só até o total', () => {
    expect(resumoPagina(3854, 39)).toEqual({ paginas: 39, de: 3801, ate: 3854 })
  })

  it('lista vazia tem uma página sem linhas', () => {
    expect(resumoPagina(0, 1)).toEqual({ paginas: 1, de: 0, ate: 0 })
  })

  it('mostra 100 por página', () => {
    expect(POR_PAGINA).toBe(100)
  })
})

describe('hrefPagina', () => {
  it('mantém a pesquisa ao mudar de página', () => {
    expect(hrefPagina('nome=RTI+LTDA&status=ativo', 2)).toBe('/processos?nome=RTI+LTDA&status=ativo&pagina=2')
  })

  it('a primeira página não leva o número no endereço', () => {
    expect(hrefPagina('q=posto&pagina=3', 1)).toBe('/processos?q=posto')
    expect(hrefPagina('pagina=3', 1)).toBe('/processos')
  })
})
