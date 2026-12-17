// Resumo "em que pé está o processo", montado só com o que está registrado (sem inventar nada e sem IA):
// status e fase, último andamento (com a idade dele) e o que está em aberto (prazos, audiências, tarefas).

import type { ProcessoRel } from './dados'

const STATUS: Record<string, string> = { ativo: 'ativo', encerrado: 'encerrado', arquivado: 'arquivado', suspenso: 'suspenso', substabelecido: 'substabelecido' }
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`

/** Texto numa linha só, cortado em `max` caracteres. */
export function resumirTexto(texto: string, max: number): string {
  const limpo = texto.replace(/\s+/g, ' ').trim()
  return limpo.length <= max ? limpo : `${limpo.slice(0, max - 1).trimEnd()}…`
}

function diasDesde(dataBr: string, hoje: string): number | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(dataBr)
  if (!m) return null
  const dias = (Date.parse(`${hoje}T00:00:00Z`) - Date.parse(`${m[3]}-${m[2]}-${m[1]}T00:00:00Z`)) / 86_400_000
  return Number.isFinite(dias) ? Math.max(0, Math.round(dias)) : null
}

export function resumoDoProcesso(p: ProcessoRel, agora: Date): string {
  const hoje = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(agora)
  const partes: string[] = [`Processo ${STATUS[p.status] ?? p.status}${p.fase ? `, em fase ${p.fase}` : ''}.`]

  const ultimo = p.andamentos[0]
  if (!ultimo) partes.push('Nenhum andamento registrado.')
  else {
    const dias = diasDesde(ultimo.data, hoje)
    partes.push(`Último andamento em ${ultimo.data} (${ultimo.tipo})${dias == null ? '' : `, há ${plural(dias, 'dia', 'dias')}`}: ${resumirTexto(ultimo.descricao, 160)}`.replace(/([^.…!?])$/, '$1.'))
  }

  const abertos = p.trabalho?.emAberto ?? []
  if (abertos.length === 0) partes.push('Nada em aberto: nenhum prazo, audiência ou tarefa pendente registrado.')
  else {
    const vencidos = abertos.filter(t => t.dataIso && t.dataIso < hoje).length
    partes.push(`Em aberto: ${plural(abertos.length, 'item', 'itens')}${vencidos ? `, ${vencidos} com data vencida` : ''}.`)
    const proximo = abertos.filter(t => t.dataIso && t.dataIso >= hoje).sort((a, b) => a.dataIso!.localeCompare(b.dataIso!))[0]
    if (proximo) partes.push(`Próximo compromisso: ${proximo.tipo} em ${proximo.data} — ${resumirTexto(proximo.titulo, 120)}.`)
  }
  return partes.join(' ')
}
