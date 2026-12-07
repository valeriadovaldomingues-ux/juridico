import { describe, expect, it } from 'vitest'
import { interpretarPreferencia, ordenacaoDaColuna, ordenarCartoes, PREFERENCIA_VAZIA } from './ordenacao'
import type { KanbanTask } from '@/types/kanban'

const t = (id: string, extra: Partial<KanbanTask> = {}) => ({ id, titulo: id, prioridade: 'media', ordem: 0, created_at: '2026-12-01T00:00:00Z', data: null, ...extra }) as KanbanTask
const ids = (xs: KanbanTask[]) => xs.map(x => x.id)

const cartoes = [
  t('sem-data', { ordem: 0 }),
  t('dia20', { ordem: 1, data: '2026-12-20', created_at: '2026-12-03T00:00:00Z', prioridade: 'baixa' }),
  t('dia09', { ordem: 2, data: '2026-12-09', created_at: '2026-12-02T00:00:00Z', prioridade: 'urgente' }),
]

describe('ordenarCartoes', () => {
  it('manual mantém a ordem de quem arrastou', () => expect(ids(ordenarCartoes(cartoes, 'manual'))).toEqual(['sem-data', 'dia20', 'dia09']))
  it('data de entrega: próxima ou distante, sem data sempre no fim', () => {
    expect(ids(ordenarCartoes(cartoes, 'entrega_proxima'))).toEqual(['dia09', 'dia20', 'sem-data'])
    expect(ids(ordenarCartoes(cartoes, 'entrega_distante'))).toEqual(['dia20', 'dia09', 'sem-data'])
  })
  it('criação e prioridade', () => {
    expect(ids(ordenarCartoes(cartoes, 'recentes'))).toEqual(['dia20', 'dia09', 'sem-data'])
    expect(ids(ordenarCartoes(cartoes, 'antigos'))).toEqual(['sem-data', 'dia09', 'dia20'])
    expect(ids(ordenarCartoes(cartoes, 'prioridade'))).toEqual(['dia09', 'sem-data', 'dia20'])
  })
  it('título compara números como números e não altera a lista original', () => {
    const lista = [t('Caso 10'), t('Caso 2')]
    expect(ids(ordenarCartoes(lista, 'titulo'))).toEqual(['Caso 2', 'Caso 10'])
    expect(ids(lista)).toEqual(['Caso 10', 'Caso 2'])
  })
})

describe('preferência no navegador', () => {
  it('coluna sem escolha própria segue o padrão', () => {
    const p = interpretarPreferencia('{"padrao":"entrega_proxima","colunas":{"abc":"manual"}}')
    expect(ordenacaoDaColuna(p, 'abc')).toBe('manual')
    expect(ordenacaoDaColuna(p, 'outra')).toBe('entrega_proxima')
  })
  it('conteúdo inválido ou ausente volta para a ordem manual', () => {
    expect(interpretarPreferencia(null)).toEqual(PREFERENCIA_VAZIA)
    expect(interpretarPreferencia('lixo')).toEqual(PREFERENCIA_VAZIA)
    expect(interpretarPreferencia('{"padrao":"x","colunas":{"a":"y"}}')).toEqual(PREFERENCIA_VAZIA)
  })
})
