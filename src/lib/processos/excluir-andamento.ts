import type { SupabaseClient } from '@supabase/supabase-js'

const CAMPOS = 'id, processo_id, data_andamento, tipo, titulo, descricao, origem, responsavel_id'

// Todas lançam ou devolvem erro: na dúvida (consulta falhou), nada é apagado.
export async function andamentoTemAta(db: SupabaseClient, andamentoId: string) {
  const { data, error } = await db.from('atas_audiencia').select('id').eq('andamento_id', andamentoId)
  if (error) throw new Error(error.message)
  return (data?.length ?? 0) > 0
}

export async function carregarAndamento(db: SupabaseClient, andamentoId: string) {
  const { data, error } = await db.from('processo_andamentos').select(CAMPOS).eq('id', andamentoId).maybeSingle()
  if (error) throw new Error(error.message)
  return data as (Record<string, unknown> & { processo_id: string }) | null
}

/** Grava a cópia em processo_andamentos_historico. Chame ANTES de apagar qualquer coisa. */
export async function registrarExclusaoDoAndamento(
  db: SupabaseClient, andamento: { processo_id: string }, andamentoId: string, userId: string,
) {
  const id = crypto.randomUUID()
  const { error } = await db.from('processo_andamentos_historico').insert({
    id, andamento_id: andamentoId, processo_id: andamento.processo_id, acao: 'exclusao', antes: andamento, depois: null, feito_por: userId,
  })
  return { id, error }
}
