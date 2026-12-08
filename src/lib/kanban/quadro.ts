import type { KanbanTask } from '@/types/kanban'

// Os criados à mão antes do botão "Adicionar cartão" ficavam escondidos e continuam assim
// (decisão da Valéria, 08/12/2026: "só daqui pra frente"). Meia-noite de 08/12 em Brasília.
const MANUAIS_A_PARTIR_DE = Date.parse('2026-12-08T00:00:00-03:00')

/**
 * O quadro do escritório mostra os cartões que vieram do Trello, os criados à mão e os que a rotina automática
 * cria dentro de uma lista (PLANILHA SEMANAL). Os da agenda e de publicações ficam no "Meu quadro".
 */
export const entraNoQuadroEscritorio = (t: Pick<KanbanTask, 'origem' | 'trello_list_id' | 'created_at'>) =>
  t.origem === 'trello' ||
  (t.origem === 'manual' && Date.parse(t.created_at) >= MANUAIS_A_PARTIR_DE) ||
  (t.origem === 'automacao' && !!t.trello_list_id)
