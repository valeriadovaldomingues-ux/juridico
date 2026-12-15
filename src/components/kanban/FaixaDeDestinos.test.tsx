import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { DndContext } from '@dnd-kit/core'
import FaixaDeDestinos from './FaixaDeDestinos'

const destinos = [
  { valor: 'p1', nome: 'Tuane', grupo: 'pessoas' as const },
  { valor: '__list__civel', nome: 'PRAZOS CÍVEIS', grupo: 'listas' as const },
  { valor: '__unassigned__', nome: 'Sem responsável', grupo: 'outros' as const },
]

const faixa = (visivel: boolean) =>
  renderToStaticMarkup(<DndContext><FaixaDeDestinos visivel={visivel} destinos={destinos} /></DndContext>)

describe('faixa de destinos ao arrastar um cartão', () => {
  it('enquanto ninguém arrasta, não aparece nada', () => {
    expect(faixa(false)).toBe('')
  })

  it('ao arrastar, mostra todas as colunas como alvo, inclusive PRAZOS CÍVEIS', () => {
    const html = faixa(true)
    expect(html).toContain('Solte aqui para mover para')
    expect(html).toContain('Tuane')
    expect(html).toContain('PRAZOS CÍVEIS')
    expect(html).toContain('Sem responsável')
  })
})
