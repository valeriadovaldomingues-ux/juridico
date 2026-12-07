import type { KanbanTask } from '@/types/kanban'

/**
 * O quadro do escritório mostra os cartões que vieram do Trello e os que a rotina automática cria
 * dentro de uma lista (PLANILHA SEMANAL). Agenda, publicações e manuais ficam no "Meu quadro".
 */
export const entraNoQuadroEscritorio = (t: Pick<KanbanTask, 'origem' | 'trello_list_id'>) =>
  t.origem === 'trello' || (t.origem === 'automacao' && !!t.trello_list_id)
