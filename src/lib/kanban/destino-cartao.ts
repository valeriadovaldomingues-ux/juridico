// "Para quem" é o cartão novo: uma pessoa, uma lista do quadro (ex.: PRAZOS CÍVEIS) ou ninguém.
// O valor escolhido é o mesmo id da coluna: id da pessoa, `__list__<id>` ou vazio.

import type { ListaMapeada } from '@/lib/kanban.service'
import type { KanbanProfile, KanbanTask } from '@/types/kanban'

const PREFIXO_LISTA = '__list__'

/** Listas que aceitam cartão novo: não são de uma pessoa, nem a de concluídos, nem as ignoradas. */
export const listasParaNovoCartao = (mapeadas: ListaMapeada[]): ListaMapeada[] =>
  mapeadas
    .filter(m => !m.profileId && m.status !== 'ignorar' && m.status !== 'concluido')
    .sort((a, b) => (a.pos ?? Infinity) - (b.pos ?? Infinity))

export const opcoesDeDestino = (pessoas: KanbanProfile[], mapeadas: ListaMapeada[]) => ({
  pessoas: pessoas.map(p => ({ valor: p.id, nome: p.nome })),
  listas:  listasParaNovoCartao(mapeadas).map(l => ({ valor: `${PREFIXO_LISTA}${l.id}`, nome: l.nome })),
})

export function camposDoDestino(destino: string): { responsavel_id: string | null; trello_list_id: string | null } {
  if (destino.startsWith(PREFIXO_LISTA)) return { responsavel_id: null, trello_list_id: destino.slice(PREFIXO_LISTA.length) }
  return { responsavel_id: destino && destino !== '__unassigned__' ? destino : null, trello_list_id: null }
}

/** Coluna em que o cartão aparece, para avisar quem criou. */
export function colunaDoDestino(
  t: Pick<KanbanTask, 'responsavel_id' | 'trello_list_id' | 'trello_list_nome'>,
  pessoas: KanbanProfile[],
): { id: string; nome: string } {
  if (t.responsavel_id) return { id: t.responsavel_id, nome: pessoas.find(p => p.id === t.responsavel_id)?.nome ?? 'responsável' }
  if (t.trello_list_id && t.trello_list_nome) return { id: `${PREFIXO_LISTA}${t.trello_list_id}`, nome: t.trello_list_nome }
  return { id: '__unassigned__', nome: 'Sem responsável' }
}

/**
 * Cartão arrastado para outra coluna: `campos` atualiza a tela na hora e `corpo` é o que se envia para gravar.
 * Em "Sem responsável" o id da lista permanece (o cartão da PLANILHA SEMANAL sem ele sumiria do quadro).
 */
export function mudancaAoMover(destino: string, mapeadas: ListaMapeada[]): { campos: Partial<KanbanTask>; corpo: Record<string, string> } {
  const { responsavel_id, trello_list_id } = camposDoDestino(destino)
  if (responsavel_id) return { campos: { responsavel_id }, corpo: { responsavel_id } }
  const lista = mapeadas.find(m => m.id === trello_list_id)
  return {
    campos: trello_list_id
      ? { responsavel_id: null, trello_list_id, trello_list_nome: lista?.nome ?? null, trello_list_pos: lista?.pos ?? null }
      : { responsavel_id: null, trello_list_nome: null },
    corpo: { destino_coluna: destino },
  }
}
