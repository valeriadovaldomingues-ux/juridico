// Coluna CONCLUÍDOS do quadro do escritório, como no Trello: todo cartão com status "concluído" aparece nela.
// É só a posição na TELA: o responsável e a lista de origem continuam gravados no cartão (a produtividade e a
// sincronização dependem deles); reabrir o cartão devolve para a coluna de antes.

import type { KanbanStatus, KanbanTask } from '@/types/kanban'
import type { ListaMapeada } from '@/lib/kanban.service'
import { chaveColuna } from './mover'

/** A lista do Trello que recebe os concluídos (mapeada como "concluido" e que não é de uma pessoa). */
export const listaDeConcluidos = (mapeadas: ListaMapeada[]): ListaMapeada | null =>
  mapeadas.find(m => m.status === 'concluido' && !m.profileId) ?? null

export const colunaConcluidos = (lista: ListaMapeada) => `__list__${lista.id}`

/** Coluna em que o cartão APARECE no quadro do escritório. */
export const colunaNaTela = (t: KanbanTask, lista: ListaMapeada | null): string =>
  lista && t.status === 'concluido' ? colunaConcluidos(lista) : chaveColuna(t)

/** Separa os concluídos (mais recentes primeiro) dos cartões que ficam nas colunas de origem. */
export function separarConcluidos(tasks: KanbanTask[], lista: ListaMapeada | null): { abertas: KanbanTask[]; concluidas: KanbanTask[] } {
  if (!lista) return { abertas: tasks, concluidas: [] }
  const quando = (t: KanbanTask) => t.concluido_em ?? ''
  return {
    abertas: tasks.filter(t => t.status !== 'concluido'),
    concluidas: tasks.filter(t => t.status === 'concluido').sort((a, b) => quando(b).localeCompare(quando(a))),
  }
}

export type SoltarNoQuadro =
  | { tipo: 'concluir' }
  | { tipo: 'reabrir'; status: KanbanStatus; responsavelId: string }
  | { tipo: 'aviso'; texto: string }
  | { tipo: 'nada' }
  | { tipo: 'normal' }

export const AVISO_REABRIR = 'Para reabrir um cartão concluído, solte na coluna de uma pessoa ou troque o status no próprio cartão.'
export const AVISO_LISTA = 'Essa coluna é uma lista do Trello: arrastando por aqui só dá para mandar para uma pessoa ou para CONCLUÍDOS.'

/** O que fazer quando `task` é solta na coluna `destino`. "normal" = regra de sempre (ordenar ou trocar o responsável). */
export function aoSoltar(task: KanbanTask, destino: string, lista: ListaMapeada | null, pessoas: string[]): SoltarNoQuadro {
  const origem = colunaNaTela(task, lista)
  if (lista) {
    if (destino === colunaConcluidos(lista)) return task.status === 'concluido' ? { tipo: 'nada' } : { tipo: 'concluir' }
    if (task.status === 'concluido') {
      return pessoas.includes(destino) ? { tipo: 'reabrir', status: 'a_fazer', responsavelId: destino } : { tipo: 'aviso', texto: AVISO_REABRIR }
    }
  }
  if (destino !== origem && !pessoas.includes(destino)) return { tipo: 'aviso', texto: AVISO_LISTA }
  return { tipo: 'normal' }
}
