import { calculateEffectiveMinutes, formatDurationMinutes } from '@/lib/agenda-time-entries'
import type { AgendaTimeEntry, UserRole } from '@/types'

/** Quem pode excluir item da agenda: toda a equipe (o cliente do portal, nunca). */
export const PAPEIS_EXCLUEM_AGENDA: UserRole[] = ['estagiario', 'comercial', 'administrativo', 'advogado', 'gerente', 'socio']

type HorasDoItem = Pick<AgendaTimeEntry, 'duracao_calculada_minutos' | 'duracao_manual_minutos' | 'usa_duracao_manual'>

export function mensagemConfirmacaoExclusao(item: { titulo: string; data_inicio: string; andamento_id?: string | null; time_entries?: HorasDoItem[] }) {
  const data = item.data_inicio.slice(0, 10).split('-').reverse().join('/')
  const linhas = [`Excluir "${item.titulo}" de ${data}?`]
  const horas = item.time_entries ?? []
  if (horas.length) {
    const total = horas.reduce((soma, h) => soma + (calculateEffectiveMinutes(h) ?? 0), 0)
    const rotulo = horas.length === 1 ? 'lançamento de horas' : 'lançamentos de horas'
    linhas.push(`Atenção: há ${horas.length} ${rotulo} (${formatDurationMinutes(total)}) neste item, que serão apagados junto.`)
  }
  if (item.andamento_id) linhas.push('O andamento deste lançamento no histórico do processo também será apagado e sai dos relatórios.')
  return linhas.join('\n\n')
}
