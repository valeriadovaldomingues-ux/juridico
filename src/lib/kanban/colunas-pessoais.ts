import { STATUS_LABELS, STATUS_ORDER, type KanbanStatus } from '@/types/kanban'

/** Cada pessoa pode dar outro nome às 4 colunas do seu "Meu quadro". O nome vale só para quem o escolheu. */
export const LIMITE_NOME_COLUNA = 40

/** Texto → nome de coluna válido, ou null (vazio / não é texto: a coluna volta ao nome original). */
export function limparNomeDaColuna(valor: unknown): string | null {
  if (typeof valor !== 'string') return null
  const nome = valor.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, LIMITE_NOME_COLUNA).trim()
  return nome || null
}

export const ehStatusDeColuna = (v: unknown): v is KanbanStatus =>
  typeof v === 'string' && (STATUS_ORDER as string[]).includes(v)

/** Nome de cada coluna: o escolhido pela pessoa ou, na falta dele, o original. */
export function nomesDasColunas(salvos: Partial<Record<KanbanStatus, string>>): Record<KanbanStatus, string> {
  return Object.fromEntries(
    STATUS_ORDER.map(status => [status, limparNomeDaColuna(salvos[status]) ?? STATUS_LABELS[status]]),
  ) as Record<KanbanStatus, string>
}
