// ─────────────────────────────────────────────────────────────────────────────
// Marketing & Inteligência Comercial — quem acessa o quê.
//
// Decisão da Valéria (14/12/2026): o módulo é só de SÓCIOS e COMERCIAL.
//   • sócios: tudo (valores, orçamento, auditoria, aprovações);
//   • comercial: funil, perdas e consulta de campanhas — sem investimento, receita,
//     orçamento nem auditoria (menor privilégio).
//
// Sem dependências além do tipo UserRole: usado pelo proxy (Edge), pelas APIs e pela UI.
// A mesma regra é repetida no banco (RLS) — esta tabela é só a camada de aplicação.
// ─────────────────────────────────────────────────────────────────────────────

import type { UserRole } from '@/types'

export const MARKETING_PAPEIS: readonly UserRole[] = ['socio', 'comercial']
export const MARKETING_ROTA = '/marketing'

export type SecaoMarketing =
  | 'dashboard' | 'canais' | 'campanhas' | 'orcamento'
  | 'solicitacoes' | 'auditoria' | 'funil' | 'perdas'

const TODAS: readonly SecaoMarketing[] = [
  'dashboard', 'canais', 'campanhas', 'orcamento', 'solicitacoes', 'auditoria', 'funil', 'perdas',
]

type Regra = { ver: readonly SecaoMarketing[]; editar: readonly SecaoMarketing[]; valoresFinanceiros: boolean }

const REGRAS: Partial<Record<UserRole, Regra>> = {
  socio: { ver: TODAS, editar: TODAS, valoresFinanceiros: true },
  comercial: {
    ver: ['campanhas', 'funil', 'perdas'],
    editar: ['funil', 'perdas'],
    valoresFinanceiros: false,
  },
}

function regraDe(role: UserRole | null | undefined): Regra | null {
  if (!role) return null
  // hasOwn: um papel inesperado ("constructor", "__proto__"...) nunca herda regra.
  return Object.prototype.hasOwnProperty.call(REGRAS, role) ? REGRAS[role] ?? null : null
}

export function secoesVisiveis(role: UserRole | null | undefined): SecaoMarketing[] {
  return [...(regraDe(role)?.ver ?? [])]
}

export function podeVer(role: UserRole | null | undefined, secao: SecaoMarketing): boolean {
  return regraDe(role)?.ver.includes(secao) ?? false
}

export function podeEditar(role: UserRole | null | undefined, secao: SecaoMarketing): boolean {
  return regraDe(role)?.editar.includes(secao) ?? false
}

/** Investimento, orçamento, receita e honorários: só quem pode ver valores financeiros. */
export function veValoresFinanceiros(role: UserRole | null | undefined): boolean {
  return regraDe(role)?.valoresFinanceiros ?? false
}
