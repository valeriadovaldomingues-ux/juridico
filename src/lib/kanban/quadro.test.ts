import { describe, expect, it } from 'vitest'
import { entraNoQuadroEscritorio } from './quadro'

describe('entraNoQuadroEscritorio', () => {
  it('mostra o que veio do Trello e o que a rotina criou numa lista', () => {
    expect(entraNoQuadroEscritorio({ origem: 'trello', trello_list_id: 'a' })).toBe(true)
    expect(entraNoQuadroEscritorio({ origem: 'automacao', trello_list_id: 'a' })).toBe(true)
  })
  it('não mostra tarefas manuais, da agenda nem automáticas sem lista', () => {
    expect(entraNoQuadroEscritorio({ origem: 'manual', trello_list_id: null })).toBe(false)
    expect(entraNoQuadroEscritorio({ origem: 'agenda', trello_list_id: null })).toBe(false)
    expect(entraNoQuadroEscritorio({ origem: 'automacao', trello_list_id: null })).toBe(false)
  })
})
