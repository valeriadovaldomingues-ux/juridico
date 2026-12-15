import { describe, expect, it } from 'vitest'
import { alertasDeConformidade, CHECKLIST, lerConformidade, situacaoConformidade } from './conformidade'

describe('checklist de conformidade (OAB / plataforma / LGPD) — aprovação sempre humana', () => {
  it('tem itens com id único, e cada um tem texto', () => {
    const ids = CHECKLIST.map(i => i.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(CHECKLIST.length).toBeGreaterThanOrEqual(6)
    for (const i of CHECKLIST) expect(i.texto.length).toBeGreaterThan(10)
  })
  it('vazio → pendente, 0 de N', () => {
    expect(situacaoConformidade({})).toMatchObject({ estado: 'pendente', marcados: 0, total: CHECKLIST.length })
  })
  it('parcial → em_andamento', () => {
    expect(situacaoConformidade({ itens: { [CHECKLIST[0].id]: true } })).toMatchObject({ estado: 'em_andamento', marcados: 1 })
  })
  it('todos marcados → aprovada, com quem revisou e quando', () => {
    const itens = Object.fromEntries(CHECKLIST.map(i => [i.id, true]))
    const s = situacaoConformidade({ itens, revisado_por: 'u1', revisado_em: '2026-12-15T10:00:00Z' })
    expect(s).toMatchObject({ estado: 'aprovada', revisadoPor: 'u1', revisadoEm: '2026-12-15T10:00:00Z' })
  })
  it('lixo no jsonb não quebra nem conta item desconhecido', () => {
    expect(situacaoConformidade(null)).toMatchObject({ estado: 'pendente' })
    expect(situacaoConformidade({ itens: { inexistente: true, [CHECKLIST[0].id]: 'sim' } })).toMatchObject({ marcados: 0 })
  })
  it('lerConformidade só aceita ids conhecidos com booleano', () => {
    expect(lerConformidade({ itens: { [CHECKLIST[0].id]: true } }).ok).toBe(true)
    expect(lerConformidade({ itens: { inventado: true } }).ok).toBe(false)
    expect(lerConformidade({ itens: { [CHECKLIST[0].id]: 'sim' } }).ok).toBe(false)
    expect(lerConformidade({}).ok).toBe(false)
  })
  it('alerta: campanha ATIVA sem checklist aprovado (fato, não bloqueio)', () => {
    const a = alertasDeConformidade([{ id: 'c1', nome: 'Meta', status: 'ativa', conformidade: {} }, { id: 'c2', nome: 'Rascunho', status: 'em_planejamento', conformidade: {} }])
    expect(a).toHaveLength(1)
    expect(a[0].campanhaId).toBe('c1')
    expect(a[0].mensagem).toMatch(/Meta/)
  })
  it('campanha ativa com checklist aprovado não alerta', () => {
    const itens = Object.fromEntries(CHECKLIST.map(i => [i.id, true]))
    expect(alertasDeConformidade([{ id: 'c1', nome: 'Meta', status: 'ativa', conformidade: { itens } }])).toEqual([])
  })
})
