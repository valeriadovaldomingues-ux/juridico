// Fonte única dos status de processo. O banco confere os mesmos valores em `processos_status_check`
// (supabase/processos_status_substabelecido_migration.sql).

export const STATUS_PROCESSO = ['ativo', 'suspenso', 'substabelecido', 'arquivado', 'encerrado'] as const
export type StatusProcessoValor = (typeof STATUS_PROCESSO)[number]

export const ROTULO_STATUS_PROCESSO: Record<StatusProcessoValor, string> = {
  ativo: 'Ativo',
  suspenso: 'Suspenso',
  substabelecido: 'Substabelecido',
  arquivado: 'Arquivado',
  encerrado: 'Encerrado',
}

export function statusProcessoValido(v: unknown): v is StatusProcessoValor {
  return typeof v === 'string' && (STATUS_PROCESSO as readonly string[]).includes(v)
}

/** Processos que ainda aparecem para trabalhar (seleção de processo em documentos, cobranças, IA e busca). */
export const STATUS_EM_ANDAMENTO: readonly StatusProcessoValor[] = ['ativo', 'suspenso']

/** Processos que aparecem na PESQUISA de processos (seletores e busca): inclui o substabelecido, que continua consultável com o status à mostra. */
export const STATUS_NA_PESQUISA: readonly StatusProcessoValor[] = ['ativo', 'suspenso', 'substabelecido']

/**
 * Processos que o escritório não acompanha mais: arquivado, baixado (encerrado) e SUBSTABELECIDO
 * (repassado a outro advogado, sem reserva). Ficam fora dos relatórios e das listas de trabalho.
 */
export const STATUS_FORA_DO_ACOMPANHAMENTO: readonly StatusProcessoValor[] = ['substabelecido', 'arquivado', 'encerrado']

/**
 * Substabelecido = passado a outro advogado, sem reserva: precisamos saber QUANDO isso aconteceu de fato.
 * Devolve a mensagem de erro, ou null se estiver tudo certo. `hoje` = AAAA-MM-DD (hora de Brasília).
 */
export function validarSubstabelecimento(status: unknown, data: unknown, hoje: string): string | null {
  if (status !== 'substabelecido') return null
  const d = typeof data === 'string' ? data.trim() : ''
  if (!d) return 'Informe a data em que o processo foi passado ao outro advogado.'
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d)
  const valida = !!m && new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).toISOString().slice(0, 10) === d
  if (!valida) return 'Data do substabelecimento inválida (use AAAA-MM-DD).'
  if (d > hoje) return 'A data do substabelecimento não pode estar no futuro.'
  return null
}

/** A data só vale enquanto o status for substabelecido; em qualquer outro status ela é apagada. */
export function dataSubstabelecimentoParaGravar(status: unknown, data: unknown): string | null {
  if (status !== 'substabelecido') return null
  const d = typeof data === 'string' ? data.trim() : ''
  return d || null
}
