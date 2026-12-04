// "Este processo passou pela PLANILHA DIÁRIA na semana anterior?" — a partir do histórico de movimentação do Kanban.
// Puro: recebe os estados já lidos do banco. Conta como "diária" a coluna PLANILHA DIÁRIA e a de entrada automática
// "Pesquisa automática DJEN (Planilha diária)" (ela alimenta a diária).

export const ehColunaDiaria = (nome: string | null | undefined): boolean =>
  /^\s*planilha di[aá]ria\s*$/i.test(nome ?? '') || /^\s*pesquisa autom[aá]tica djen/i.test(nome ?? '')

export interface EstadoCartao { lista_nome: string | null; arquivado: boolean; em: string }

const diaBrasilia = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' })
const somar = (d: string, n: number) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10) }

/** Dias (AAAA-MM-DD, horário de Brasília) em que UM cartão esteve numa coluna da diária (e não arquivado), recortados na semana. */
export function diasNaDiaria(estados: EstadoCartao[], semana: { inicio: string; fim: string }, agora: Date = new Date()): string[] {
  const ordem = [...estados].sort((a, b) => a.em.localeCompare(b.em))
  const dias = new Set<string>()
  ordem.forEach((e, i) => {
    if (!ehColunaDiaria(e.lista_nome) || e.arquivado) return
    const ini = diaBrasilia(e.em)
    const fim = diaBrasilia(ordem[i + 1]?.em ?? agora.toISOString())
    let d = ini > semana.inicio ? ini : semana.inicio
    const ate = fim < semana.fim ? fim : semana.fim
    while (d <= ate) { dias.add(d); d = somar(d, 1) }
  })
  return [...dias].sort()
}

/** Quando o registro de movimentações começou (dia de Brasília) e se ele cobre a semana inteira. */
export const coberturaCompleta = (inicioRegistro: string | null, semana: { inicio: string }): boolean =>
  !!inicioRegistro && diaBrasilia(inicioRegistro) <= semana.inicio
export const diaDoRegistro = (inicioRegistro: string | null): string | null => (inicioRegistro ? diaBrasilia(inicioRegistro) : null)
