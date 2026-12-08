import type { UserRole } from '@/types'

export type PessoaDaEquipe = { id: string; nome: string; cor_kanban: string | null; role: UserRole }

/**
 * Equipe ativa em ordem alfabética. Usa a função perfis_equipe do banco: lida direto da tabela
 * profiles, a lista só traz a própria pessoa para quem não é sócio nem gerente.
 */
export async function listarEquipe(banco: { rpc: (nome: string) => PromiseLike<{ data: unknown; error: { message: string } | null }> }) {
  const { data, error } = await banco.rpc('perfis_equipe')
  const equipe = [...((data ?? []) as PessoaDaEquipe[])].sort((a, b) => (a.nome ?? '').localeCompare(b.nome ?? '', 'pt-BR'))
  return { equipe, error }
}
