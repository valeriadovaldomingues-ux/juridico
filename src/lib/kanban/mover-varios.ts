// Mover vários cartões de uma vez para uma coluna (seleção no Kanban do escritório).
// Cada cartão segue a mesma regra de arrastar um só (aoSoltar + mudancaAoMover); aqui só se junta o lote.

import type { ListaMapeada } from '@/lib/kanban.service'
import type { KanbanProfile, KanbanTask } from '@/types/kanban'
import { aoSoltar, colunaConcluidos, colunaNaTela, listaDeConcluidos } from './concluidos'
import { listasParaNovoCartao, mudancaAoMover } from './destino-cartao'

export interface DestinoDeMover { valor: string; nome: string; grupo: 'pessoas' | 'listas' | 'outros' }

/** Colunas que aceitam cartões soltos em lote: pessoas, listas do quadro, CONCLUÍDOS e "Sem responsável". */
export function destinosDeMover(pessoas: Pick<KanbanProfile, 'id' | 'nome'>[], mapeadas: ListaMapeada[]): DestinoDeMover[] {
  const concluidos = listaDeConcluidos(mapeadas)
  return [
    ...pessoas.map(p => ({ valor: p.id, nome: p.nome, grupo: 'pessoas' as const })),
    ...listasParaNovoCartao(mapeadas).map(l => ({ valor: `__list__${l.id}`, nome: l.nome, grupo: 'listas' as const })),
    ...(concluidos ? [{ valor: colunaConcluidos(concluidos), nome: concluidos.nome, grupo: 'outros' as const }] : []),
    { valor: '__unassigned__', nome: 'Sem responsável', grupo: 'outros' as const },
  ]
}

export interface MovimentoPlanejado {
  id: string
  /** O que muda na tela, na hora. */
  campos: Partial<KanbanTask>
  /** O que se envia para gravar (PATCH /api/kanban-tasks/:id). */
  corpo: Record<string, unknown>
}

/**
 * `selecionados` na ordem em que aparecem na tela; `todas` = todos os cartões do quadro (para achar o fim da coluna).
 * Quem já está na coluna de destino fica de fora. Os demais entram no fim dela, nessa ordem.
 */
export function planejarMoverVarios(selecionados: KanbanTask[], destino: string, mapeadas: ListaMapeada[], todas: KanbanTask[]): MovimentoPlanejado[] {
  const concluidos = listaDeConcluidos(mapeadas)
  const ordens = todas.filter(t => colunaNaTela(t, concluidos) === destino).map(t => t.ordem)
  let proxima = ordens.length ? Math.max(...ordens) + 1 : 0
  const { campos: camposDoDestino, corpo: corpoDoDestino } = mudancaAoMover(destino, mapeadas)

  const plano: MovimentoPlanejado[] = []
  for (const task of selecionados) {
    if (colunaNaTela(task, concluidos) === destino) continue
    const acao = aoSoltar(task, destino, concluidos)
    if (acao.tipo === 'nada') continue
    if (acao.tipo === 'concluir') {
      plano.push({ id: task.id, campos: { status: 'concluido', concluido_em: new Date().toISOString() }, corpo: { status: 'concluido' } })
      continue
    }
    const ordem = proxima++
    if (acao.tipo === 'reabrir') {
      plano.push({
        id: task.id,
        campos: { ...camposDoDestino, status: acao.status, concluido_em: null, ordem },
        corpo: { ...corpoDoDestino, status: acao.status, ordem },
      })
    } else {
      plano.push({ id: task.id, campos: { ...camposDoDestino, ordem }, corpo: { ...corpoDoDestino, ordem } })
    }
  }
  return plano
}
