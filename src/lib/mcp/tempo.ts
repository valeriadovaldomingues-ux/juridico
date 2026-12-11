import { lerTempo, type EntradaHoras } from '@/lib/horas/lancar'

// Tempo gasto a partir dos argumentos de uma ferramenta: `inicio`+`fim`, ou `horas`+`minutos`, ou só `minutos` (90 vira 1h30).
export function entradaDeTempo(args: Record<string, unknown>, data: string): EntradaHoras {
  if (typeof args.inicio === 'string' || typeof args.fim === 'string') {
    return { data, modo: 'periodo', inicio: args.inicio, fim: args.fim }
  }
  let h = Number(args.horas ?? 0)
  let m = Number(args.minutos ?? 0)
  if (!args.horas && m >= 60) { h = Math.floor(m / 60); m = m % 60 }
  return { data, modo: 'duracao', horas: h, minutos: m }
}

export const lerTempoDosArgumentos = (args: Record<string, unknown>, data: string) => lerTempo(entradaDeTempo(args, data))

/** O usuário informou algum campo de tempo? (para exigir o tempo antes de ler valores padrão) */
export const informouTempo = (args: Record<string, unknown>) =>
  [args.inicio, args.fim, args.horas, args.minutos].some(v => v !== undefined && v !== null && v !== '')

export const formatarTempo = (minutos: number) => `${Math.floor(minutos / 60)}h${String(minutos % 60).padStart(2, '0')}`
export const hojeBrasilia = () => new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10)
