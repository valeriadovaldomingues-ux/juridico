import { describe, expect, it } from 'vitest'
import { ADVOGADO_RESPONSAVEL_ID, CRISTIANO_ID, RESPONSAVEIS_PERMITIDOS, quemCuidaOuResponsavel, responsavelPermitido } from './responsavel'

describe('quemCuidaOuResponsavel', () => {
  it('prefere quem cuida do caso', () => {
    expect(quemCuidaOuResponsavel({ advogado_caso_id: 'debora', advogado_responsavel_id: ADVOGADO_RESPONSAVEL_ID })).toBe('debora')
  })
  it('sem ninguém cuidando, cai na responsável', () => {
    expect(quemCuidaOuResponsavel({ advogado_caso_id: null, advogado_responsavel_id: ADVOGADO_RESPONSAVEL_ID })).toBe(ADVOGADO_RESPONSAVEL_ID)
    expect(quemCuidaOuResponsavel({})).toBeNull()
  })
})

describe('responsável pelo processo: Valéria ou Cristiano', () => {
  it('só os dois sócios são permitidos; a Valéria é o padrão', () => {
    expect(RESPONSAVEIS_PERMITIDOS[0].id).toBe(ADVOGADO_RESPONSAVEL_ID)
    expect(responsavelPermitido(ADVOGADO_RESPONSAVEL_ID)).toBe(true)
    expect(responsavelPermitido(CRISTIANO_ID)).toBe(true)
    expect(responsavelPermitido('outra-pessoa')).toBe(false)
    expect(responsavelPermitido(null)).toBe(false)
  })
})
