import { describe, expect, it } from 'vitest'
import { destinosDeMover, planejarMoverVarios } from './mover-varios'
import type { ListaMapeada } from '@/lib/kanban.service'
import type { KanbanTask } from '@/types/kanban'

const pessoas = [{ id: 'p1', nome: 'Beatriz', cor_kanban: null, role: 'advogado' }, { id: 'p2', nome: 'Débora', cor_kanban: null, role: 'advogado' }]
const lista = (id: string, nome: string, extra: Partial<ListaMapeada> = {}): ListaMapeada => ({ id, nome, pos: 1, profileId: null, status: 'a_fazer', ...extra })
const mapeadas = [
  lista('l2', 'PRAZOS CÍVEIS', { pos: 2 }),
  lista('l1', 'PLANILHA DIÁRIA', { pos: 1 }),
  lista('lc', 'CONCLUÍDOS', { status: 'concluido' }),
  lista('li', 'MODELOS', { status: 'ignorar' }),
]
const card = (id: string, extra: Partial<KanbanTask> = {}): KanbanTask =>
  ({ id, status: 'a_fazer', ordem: 0, responsavel_id: 'p1', trello_list_id: null, trello_list_nome: null, ...extra }) as KanbanTask

describe('destinosDeMover', () => {
  it('oferece pessoas, listas, concluídos e "Sem responsável", sem as listas ignoradas', () => {
    expect(destinosDeMover(pessoas, mapeadas)).toEqual([
      { valor: 'p1', nome: 'Beatriz', grupo: 'pessoas' },
      { valor: 'p2', nome: 'Débora', grupo: 'pessoas' },
      { valor: '__list__l1', nome: 'PLANILHA DIÁRIA', grupo: 'listas' },
      { valor: '__list__l2', nome: 'PRAZOS CÍVEIS', grupo: 'listas' },
      { valor: '__list__lc', nome: 'CONCLUÍDOS', grupo: 'outros' },
      { valor: '__unassigned__', nome: 'Sem responsável', grupo: 'outros' },
    ])
  })

  it('sem lista de concluídos mapeada, não oferece essa coluna', () => {
    const semConcluidos = mapeadas.filter(m => m.id !== 'lc')
    expect(destinosDeMover(pessoas, semConcluidos).map(d => d.valor)).not.toContain('__list__lc')
  })
})

describe('planejarMoverVarios', () => {
  it('para uma pessoa: troca o responsável e põe os cartões no fim da coluna, na ordem recebida', () => {
    const naColuna = card('d1', { responsavel_id: 'p2', ordem: 4 })
    const a = card('a'), b = card('b')
    const plano = planejarMoverVarios([a, b], 'p2', mapeadas, [naColuna, a, b])
    expect(plano).toEqual([
      { id: 'a', campos: { responsavel_id: 'p2', ordem: 5 }, corpo: { responsavel_id: 'p2', ordem: 5 } },
      { id: 'b', campos: { responsavel_id: 'p2', ordem: 6 }, corpo: { responsavel_id: 'p2', ordem: 6 } },
    ])
  })

  it('para uma lista: sai da pessoa e ganha a lista, como ao arrastar um só', () => {
    const a = card('a')
    const [mov] = planejarMoverVarios([a], '__list__l2', mapeadas, [a])
    expect(mov.campos).toMatchObject({ responsavel_id: null, trello_list_id: 'l2', trello_list_nome: 'PRAZOS CÍVEIS', ordem: 0 })
    expect(mov.corpo).toEqual({ destino_coluna: '__list__l2', ordem: 0 })
  })

  it('para concluídos: só conclui (sem mexer em responsável nem ordem)', () => {
    const a = card('a')
    const [mov] = planejarMoverVarios([a], '__list__lc', mapeadas, [a])
    expect(mov.corpo).toEqual({ status: 'concluido' })
    expect(mov.campos).toMatchObject({ status: 'concluido', concluido_em: expect.any(String) })
    expect(mov.campos).not.toHaveProperty('responsavel_id')
  })

  it('concluído movido para outra coluna é reaberto', () => {
    const a = card('a', { status: 'concluido', concluido_em: '2026-12-01' })
    const [mov] = planejarMoverVarios([a], 'p2', mapeadas, [a])
    expect(mov.corpo).toEqual({ responsavel_id: 'p2', status: 'a_fazer', ordem: 0 })
    expect(mov.campos).toMatchObject({ responsavel_id: 'p2', status: 'a_fazer', concluido_em: null })
  })

  it('ignora o que já está na coluna de destino', () => {
    const jaLa = card('a', { responsavel_id: 'p2' })
    const concluido = card('c', { status: 'concluido' })
    expect(planejarMoverVarios([jaLa], 'p2', mapeadas, [jaLa])).toEqual([])
    expect(planejarMoverVarios([concluido], '__list__lc', mapeadas, [concluido])).toEqual([])
  })

  it('"Sem responsável" mantém o id da lista, como ao arrastar um só', () => {
    const a = card('a', { responsavel_id: null, trello_list_id: 'l1', trello_list_nome: 'PLANILHA DIÁRIA' })
    const [mov] = planejarMoverVarios([a], '__unassigned__', mapeadas, [a])
    expect(mov.campos).toMatchObject({ responsavel_id: null, trello_list_nome: null })
    expect(mov.campos).not.toHaveProperty('trello_list_id')
    expect(mov.corpo).toEqual({ destino_coluna: '__unassigned__', ordem: 0 })
  })
})
