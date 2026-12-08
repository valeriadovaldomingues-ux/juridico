import { describe, expect, it } from 'vitest'
import { camposDoDestino, colunaDoDestino, listasParaNovoCartao, opcoesDeDestino } from './destino-cartao'
import type { ListaMapeada } from '@/lib/kanban.service'

const pessoas = [{ id: 'p1', nome: 'Beatriz', cor_kanban: null, role: 'advogado' }, { id: 'p2', nome: 'Débora', cor_kanban: null, role: 'advogado' }]
const lista = (id: string, nome: string, extra: Partial<ListaMapeada> = {}): ListaMapeada => ({ id, nome, pos: 1, profileId: null, status: 'a_fazer', ...extra })
const mapeadas = [
  lista('l2', 'PRAZOS CÍVEIS', { pos: 2 }),
  lista('l1', 'PLANILHA DIÁRIA', { pos: 1 }),
  lista('lp', 'Beatriz', { profileId: 'p1' }),
  lista('lc', 'CONCLUÍDOS', { status: 'concluido' }),
  lista('li', 'MODELOS', { status: 'ignorar' }),
]

describe('listasParaNovoCartao', () => {
  it('oferece só as listas que não são de pessoa, concluídos ou ignoradas, na ordem do quadro', () => {
    expect(listasParaNovoCartao(mapeadas).map(l => l.id)).toEqual(['l1', 'l2'])
  })
})

describe('opcoesDeDestino', () => {
  it('junta pessoas e listas', () => {
    expect(opcoesDeDestino(pessoas, mapeadas)).toEqual({
      pessoas: [{ valor: 'p1', nome: 'Beatriz' }, { valor: 'p2', nome: 'Débora' }],
      listas: [{ valor: '__list__l1', nome: 'PLANILHA DIÁRIA' }, { valor: '__list__l2', nome: 'PRAZOS CÍVEIS' }],
    })
  })
})

describe('camposDoDestino', () => {
  it('pessoa vira responsável', () => {
    expect(camposDoDestino('p2')).toEqual({ responsavel_id: 'p2', trello_list_id: null })
  })
  it('lista fica sem responsável', () => {
    expect(camposDoDestino('__list__l2')).toEqual({ responsavel_id: null, trello_list_id: 'l2' })
  })
  it('sem destino fica sem responsável e sem lista', () => {
    expect(camposDoDestino('')).toEqual({ responsavel_id: null, trello_list_id: null })
    expect(camposDoDestino('__unassigned__')).toEqual({ responsavel_id: null, trello_list_id: null })
  })
})

describe('colunaDoDestino', () => {
  it('diz em que coluna o cartão novo aparece', () => {
    expect(colunaDoDestino({ responsavel_id: 'p1' }, pessoas)).toEqual({ id: 'p1', nome: 'Beatriz' })
    expect(colunaDoDestino({ responsavel_id: null, trello_list_id: 'l2', trello_list_nome: 'PRAZOS CÍVEIS' }, pessoas)).toEqual({ id: '__list__l2', nome: 'PRAZOS CÍVEIS' })
    expect(colunaDoDestino({ responsavel_id: null }, pessoas)).toEqual({ id: '__unassigned__', nome: 'Sem responsável' })
  })
})
