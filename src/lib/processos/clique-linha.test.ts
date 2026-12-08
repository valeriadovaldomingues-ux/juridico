import { describe, expect, it } from 'vitest'
import { acaoDoClique } from './clique-linha'

const clique = {
  button: 0, metaKey: false, ctrlKey: false, shiftKey: false,
  sobreControle: false, textoSelecionado: '',
}

describe('acaoDoClique', () => {
  it('clique comum em qualquer ponto da linha abre o processo', () => {
    expect(acaoDoClique(clique)).toBe('abrir')
  })

  it.each(['metaKey', 'ctrlKey', 'shiftKey'] as const)('com %s abre em outra aba', (tecla) => {
    expect(acaoDoClique({ ...clique, [tecla]: true })).toBe('nova-aba')
  })

  it('o botão do meio abre em outra aba', () => {
    expect(acaoDoClique({ ...clique, button: 1 })).toBe('nova-aba')
  })

  it('o botão direito não faz nada', () => {
    expect(acaoDoClique({ ...clique, button: 2 })).toBe('nada')
  })

  it('quem está selecionando texto (copiar o número) não sai da lista', () => {
    expect(acaoDoClique({ ...clique, textoSelecionado: '5036005-26.2020' })).toBe('nada')
  })

  it('link ou botão dentro da linha cuida do próprio clique', () => {
    expect(acaoDoClique({ ...clique, sobreControle: true })).toBe('nada')
  })
})
