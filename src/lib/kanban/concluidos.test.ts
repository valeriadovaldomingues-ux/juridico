import { describe, expect, it } from 'vitest'
import type { KanbanTask } from '@/types/kanban'
import { aoSoltar, colunaNaTela, listaDeConcluidos, separarConcluidos } from './concluidos'

const mapeadas = [
  { id: 'deb', nome: 'Débora', pos: 1, profileId: 'u-deb', status: 'a_fazer' },
  { id: 'prazos', nome: 'PRAZOS', pos: 2, profileId: null, status: 'a_fazer' },
  { id: 'fim', nome: 'CONCLUÍDOS', pos: 3, profileId: null, status: 'concluido' },
]
const lista = listaDeConcluidos(mapeadas)!
const cartao = (extra: Partial<KanbanTask> = {}) => ({ id: 'c1', status: 'a_fazer', responsavel_id: 'u-deb', trello_list_id: 'deb', trello_list_nome: 'Débora', concluido_em: null, ...extra }) as KanbanTask
const pessoas = ['u-deb', 'u-cris']

describe('coluna CONCLUÍDOS', () => {
  it('é a lista mapeada como concluído', () => expect(lista.nome).toBe('CONCLUÍDOS'))

  it('cartão marcado como concluído aparece em CONCLUÍDOS sem perder o responsável', () => {
    const t = cartao({ status: 'concluido' })
    expect(colunaNaTela(t, lista)).toBe('__list__fim')
    expect(t.responsavel_id).toBe('u-deb')
    expect(colunaNaTela(cartao(), lista)).toBe('u-deb')
  })

  it('separa abertos e concluídos, os concluídos mais recentes primeiro', () => {
    const r = separarConcluidos([cartao(), cartao({ id: 'a', status: 'concluido', concluido_em: '2026-12-01' }), cartao({ id: 'b', status: 'concluido', concluido_em: '2026-12-07' })], lista)
    expect(r.abertas.map(t => t.id)).toEqual(['c1'])
    expect(r.concluidas.map(t => t.id)).toEqual(['b', 'a'])
  })

  it('arrastar para CONCLUÍDOS conclui (o caso que não funcionava)', () => {
    expect(aoSoltar(cartao(), '__list__fim', lista, pessoas)).toEqual({ tipo: 'concluir' })
    expect(aoSoltar(cartao({ status: 'concluido' }), '__list__fim', lista, pessoas)).toEqual({ tipo: 'nada' })
  })

  it('arrastar um concluído para uma pessoa reabre e atribui a ela', () => {
    expect(aoSoltar(cartao({ status: 'concluido' }), 'u-cris', lista, pessoas)).toEqual({ tipo: 'reabrir', status: 'a_fazer', responsavelId: 'u-cris' })
  })

  it('o que não dá para fazer arrastando avisa, em vez de não acontecer nada', () => {
    expect(aoSoltar(cartao(), '__list__prazos', lista, pessoas).tipo).toBe('aviso')
    expect(aoSoltar(cartao({ status: 'concluido' }), '__list__prazos', lista, pessoas).tipo).toBe('aviso')
    expect(aoSoltar(cartao(), 'u-cris', lista, pessoas)).toEqual({ tipo: 'normal' })
    expect(aoSoltar(cartao(), 'u-deb', lista, pessoas)).toEqual({ tipo: 'normal' })
  })

  it('sem lista de concluídos mapeada, nada muda', () => {
    const t = cartao({ status: 'concluido' })
    expect(colunaNaTela(t, null)).toBe('u-deb')
    expect(separarConcluidos([t], null).abertas).toEqual([t])
  })
})
