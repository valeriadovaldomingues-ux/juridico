import { describe, expect, it } from 'vitest'
import { entraNoQuadroEscritorio } from './quadro'

const antigo = '2026-11-18T12:00:00+00:00'
const novo = '2026-12-08T12:00:00.123456+00:00'

describe('entraNoQuadroEscritorio', () => {
  it('mostra o que veio do Trello e o que a rotina criou numa lista', () => {
    expect(entraNoQuadroEscritorio({ origem: 'trello', trello_list_id: 'a', created_at: antigo })).toBe(true)
    expect(entraNoQuadroEscritorio({ origem: 'automacao', trello_list_id: 'a', created_at: antigo })).toBe(true)
  })
  it('mostra o cartão criado à mão de 07/12/2026 em diante', () => {
    // os prazos lançados na noite de 07/12 (Brasília) já são 08/12 em UTC
    expect(entraNoQuadroEscritorio({ origem: 'manual', trello_list_id: null, created_at: '2026-12-08T01:12:53+00:00' })).toBe(true)
    expect(entraNoQuadroEscritorio({ origem: 'manual', trello_list_id: null, created_at: novo })).toBe(true)
    expect(entraNoQuadroEscritorio({ origem: 'manual', trello_list_id: 'a', created_at: '2026-12-07T03:00:00+00:00' })).toBe(true)
  })
  it('não mostra os criados à mão antes disso (horário de Brasília)', () => {
    expect(entraNoQuadroEscritorio({ origem: 'manual', trello_list_id: null, created_at: antigo })).toBe(false)
    expect(entraNoQuadroEscritorio({ origem: 'manual', trello_list_id: null, created_at: '2026-12-07T02:59:59+00:00' })).toBe(false)
  })
  it('não mostra o que é da agenda, de publicações nem automático sem lista', () => {
    expect(entraNoQuadroEscritorio({ origem: 'agenda', trello_list_id: null, created_at: novo })).toBe(false)
    expect(entraNoQuadroEscritorio({ origem: 'publicacao', trello_list_id: null, created_at: novo })).toBe(false)
    expect(entraNoQuadroEscritorio({ origem: 'automacao', trello_list_id: null, created_at: novo })).toBe(false)
  })
})
