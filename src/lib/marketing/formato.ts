// Marketing — formatação e leitura de valores. Puro.

/** Lê um valor em reais digitado à brasileira. Vazio → null; texto inválido → NaN. */
export function lerValorBR(entrada: string | null | undefined): number | null {
  if (entrada === null || entrada === undefined) return null
  const t = entrada.replace(/R\$/gi, '').replace(/\s/g, '')
  if (t === '') return null
  if (t.includes(',')) return Number(t.replace(/\./g, '').replace(',', '.'))
  if (/^\d{1,3}(\.\d{3})+$/.test(t)) return Number(t.replace(/\./g, ''))
  return Number(t)
}

/** Lê um contador inteiro. Vazio → null; inválido → NaN (nunca vira zero). */
export function lerInteiro(entrada: string): number | null {
  const t = entrada.trim()
  if (t === '') return null
  return /^\d+$/.test(t) ? Number(t) : Number.NaN
}

export function formatarBRL(valor: number): string {
  return valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}

export function formatarNumero(valor: number): string {
  return valor.toLocaleString('pt-BR', { maximumFractionDigits: 1 })
}

/** "2026-11-15" → "15/11/2026" sem passar por Date (evita escorregar de dia por fuso). */
export function formatarDataISO(iso: string | null | undefined): string {
  const m = iso ? /^(\d{4})-(\d{2})-(\d{2})/.exec(iso) : null
  return m ? `${m[3]}/${m[2]}/${m[1]}` : '—'
}

export function formatarDataHora(iso: string | null | undefined): string {
  if (!iso) return '—'
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo' })
}

/** Primeiro dia do mês corrente (America/Sao_Paulo) no formato AAAA-MM-01. */
export function mesAtual(hoje: Date = new Date()): string {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit' }).format(hoje)
  return `${p.slice(0, 7)}-01`
}

export const ROTULO_STATUS_CAMPANHA: Record<string, string> = {
  em_planejamento: 'Em planejamento', aguardando_aprovacao: 'Aguardando aprovação', aprovada: 'Aprovada',
  ativa: 'Ativa', pausada: 'Pausada', encerrada: 'Encerrada', cancelada: 'Cancelada',
  aguardando_informacoes: 'Aguardando informações',
}
export const ROTULO_SITUACAO_CANAL: Record<string, string> = {
  em_analise: 'Em análise', planejado: 'Planejado', ativo: 'Ativo', pausado: 'Pausado', encerrado: 'Encerrado',
}
export const ROTULO_STATUS_SOLICITACAO: Record<string, string> = {
  pendente: 'Pendente', visualizada: 'Visualizada', em_andamento: 'Em andamento', respondida: 'Respondida', concluida: 'Concluída',
}
export const ROTULO_PRIORIDADE: Record<string, string> = { baixa: 'Baixa', media: 'Média', alta: 'Alta', urgente: 'Urgente' }
