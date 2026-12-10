// Etiquetas de cor dos cartões do Kanban (como no Trello): compartilhadas pela equipe, com cor e nome opcional.
// Sem dependências de servidor: vale no navegador e nas rotas.

export interface Etiqueta {
  id: string
  nome: string
  cor: string
}

export const LIMITE_NOME_ETIQUETA = 30

// As classes ficam escritas por inteiro para o Tailwind enxergá-las.
export const PALETA_ETIQUETAS = [
  { chave: 'verde',      rotulo: 'Verde',      classes: 'bg-emerald-500 text-white' },
  { chave: 'amarelo',    rotulo: 'Amarelo',    classes: 'bg-yellow-400 text-yellow-950' },
  { chave: 'laranja',    rotulo: 'Laranja',    classes: 'bg-orange-500 text-white' },
  { chave: 'vermelho',   rotulo: 'Vermelho',   classes: 'bg-red-500 text-white' },
  { chave: 'roxo',       rotulo: 'Roxo',       classes: 'bg-purple-500 text-white' },
  { chave: 'azul',       rotulo: 'Azul',       classes: 'bg-blue-600 text-white' },
  { chave: 'azul_claro', rotulo: 'Azul claro', classes: 'bg-sky-400 text-sky-950' },
  { chave: 'rosa',       rotulo: 'Rosa',       classes: 'bg-pink-500 text-white' },
  { chave: 'cinza',      rotulo: 'Cinza',      classes: 'bg-slate-500 text-white' },
  { chave: 'marrom',     rotulo: 'Marrom',     classes: 'bg-amber-800 text-white' },
] as const

export const COR_PADRAO_ETIQUETA = 'cinza'

export const ehCorDeEtiqueta = (v: unknown): v is (typeof PALETA_ETIQUETAS)[number]['chave'] =>
  typeof v === 'string' && PALETA_ETIQUETAS.some(c => c.chave === v)

/** A cor da paleta; cor desconhecida cai na padrão para a etiqueta nunca ficar invisível. */
export const corDaEtiqueta = (chave: string) =>
  PALETA_ETIQUETAS.find(c => c.chave === chave) ?? PALETA_ETIQUETAS.find(c => c.chave === COR_PADRAO_ETIQUETA)!

/** Nome é opcional (etiqueta só de cor): devolve '' quando vazio ou quando não é texto. */
export function limparNomeDaEtiqueta(valor: unknown): string {
  if (typeof valor !== 'string') return ''
  return valor.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, LIMITE_NOME_ETIQUETA).trim()
}

/** Editar ou apagar uma etiqueta (ela é de todos): quem criou, sócio e gerente. */
export function podeMexerNaEtiqueta(etiqueta: { criado_por: string | null }, quem: { id: string; role: string }): boolean {
  return quem.role === 'socio' || quem.role === 'gerente' || (!!etiqueta.criado_por && etiqueta.criado_por === quem.id)
}
