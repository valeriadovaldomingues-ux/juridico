// A lista de processos é dividida em páginas: o banco devolve no máximo 1.000 linhas por consulta,
// e sem páginas o resto sumia sem aviso.
export const POR_PAGINA = 100

export function paginaPedida(valor: string | undefined): number {
  const n = Number(valor)
  return Number.isInteger(n) && n >= 1 ? n : 1
}

export function resumoPagina(total: number, pagina: number) {
  const paginas = Math.max(1, Math.ceil(total / POR_PAGINA))
  if (total === 0) return { paginas, de: 0, ate: 0 }
  return { paginas, de: (pagina - 1) * POR_PAGINA + 1, ate: Math.min(pagina * POR_PAGINA, total) }
}

/** Endereço de uma página, mantendo a pesquisa e os filtros atuais. */
export function hrefPagina(consulta: string, pagina: number): string {
  const params = new URLSearchParams(consulta)
  if (pagina > 1) params.set('pagina', String(pagina))
  else params.delete('pagina')
  const resto = params.toString()
  return resto ? `/processos?${resto}` : '/processos'
}
