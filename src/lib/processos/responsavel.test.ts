import { describe, expect, it } from 'vitest'
import { ADVOGADO_RESPONSAVEL_ID, papelPodeCuidarDoCaso, quemCuidaOuResponsavel } from './responsavel'

describe('quemCuidaOuResponsavel', () => {
  it('prefere quem cuida do caso', () => {
    expect(quemCuidaOuResponsavel({ advogado_caso_id: 'debora', advogado_responsavel_id: ADVOGADO_RESPONSAVEL_ID })).toBe('debora')
  })
  it('sem ninguém cuidando, cai na responsável', () => {
    expect(quemCuidaOuResponsavel({ advogado_caso_id: null, advogado_responsavel_id: ADVOGADO_RESPONSAVEL_ID })).toBe(ADVOGADO_RESPONSAVEL_ID)
    expect(quemCuidaOuResponsavel({})).toBeNull()
  })
})

describe('quem pode ser responsável / cuidar do caso', () => {
  it('sócios, advogados e gerente; estagiário, administrativo e comercial não', () => {
    for (const r of ['socio', 'advogado', 'gerente']) expect(papelPodeCuidarDoCaso(r)).toBe(true)
    for (const r of ['estagiario', 'administrativo', 'comercial', null, undefined]) expect(papelPodeCuidarDoCaso(r)).toBe(false)
  })
})
