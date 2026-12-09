import type { AgendaTimeEntryDraft } from '@/lib/agenda-time-entries'

/** Tipos da Agenda que são trabalho para o cliente: sempre precisam de tempo (regra de 09/12/2026). */
export const TIPOS_QUE_EXIGEM_HORAS = ['reuniao', 'atendimento', 'ligacao', 'consultoria'] as const

const MAX_MINUTOS = 24 * 60

export function exigeHoras(tipo: string): boolean {
  return (TIPOS_QUE_EXIGEM_HORAS as readonly string[]).includes(tipo)
}

/**
 * Lê o tempo digitado: "90", "45min", "1h", "1h30", "2h 15", "1:30", "1,5h".
 * Devolve minutos (1 a 1440) ou null se não der para entender.
 */
export function lerMinutos(texto: string): number | null {
  const t = texto.trim().toLowerCase()
  if (!t) return null
  let minutos: number | null = null

  let m: RegExpMatchArray | null
  if ((m = t.match(/^(\d+)\s*(?:min|m)?$/))) {
    minutos = Number(m[1])
  } else if ((m = t.match(/^(\d+):(\d{1,2})$/))) {
    if (Number(m[2]) >= 60) return null
    minutos = Number(m[1]) * 60 + Number(m[2])
  } else if ((m = t.match(/^(\d+)[.,](\d+)\s*h$/))) {
    minutos = Math.round(Number(`${m[1]}.${m[2]}`) * 60)
  } else if ((m = t.match(/^(\d+)\s*h(?:\s*(\d{1,2}))?\s*(?:min|m)?$/))) {
    const resto = m[2] ? Number(m[2]) : 0
    if (resto >= 60) return null
    minutos = Number(m[1]) * 60 + resto
  }

  if (minutos === null || !Number.isFinite(minutos) || minutos <= 0 || minutos > MAX_MINUTOS) return null
  return minutos
}

/** Item que já existe, é desse tipo e ainda não tem nenhum lançamento de horas: vira aviso vermelho. */
export function faltaLancarHoras(item: { tipo: string; status: string; time_entries?: unknown[] | null }): boolean {
  if (!exigeHoras(item.tipo) || item.status === 'cancelado') return false
  return (item.time_entries ?? []).length === 0
}

/** Lançamento de horas gravado junto com o item novo (duração informada à mão, ligada ao cliente). */
export function lancamentoDoItem(
  item: { id: string; titulo: string; data_inicio: string; hora_inicio?: string | null; cliente_id?: string | null; processo_id?: string | null },
  minutos: number,
): AgendaTimeEntryDraft {
  const hora = (item.hora_inicio ?? '').slice(0, 5) || '09:00'
  return {
    agenda_item_id: item.id,
    cliente_id: item.cliente_id ?? null,
    processo_id: item.processo_id ?? null,
    descricao_atividade: item.titulo,
    inicio_em: new Date(`${item.data_inicio}T${hora}:00`).toISOString(),
    fim_em: null,
    usa_duracao_manual: true,
    duracao_manual_minutos: minutos,
    cobravel: true,
    status_cobranca: 'pendente',
  }
}
