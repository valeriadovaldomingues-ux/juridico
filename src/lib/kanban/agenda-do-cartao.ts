// Cartão do Kanban ligado a um compromisso da Agenda (agenda_item_id): concluir o cartão dá baixa no compromisso.
// Só mexe no que ainda está pendente: o que já foi concluído ou cancelado na Agenda fica como está.
// É um complemento: se a Agenda não deixar gravar, o cartão continua concluído e quem chamou não é derrubado.

/** O mínimo do cliente do banco que este ajudante usa (serve ao Supabase da tela e ao do conector do assistente). */
interface BancoDaAgenda {
  from: (tabela: 'agenda_items') => {
    update: (valores: { status: string }) => {
      eq: (coluna: string, valor: string) => { eq: (coluna: string, valor: string) => { select: (colunas: string) => PromiseLike<{ data: unknown[] | null; error: { message: string } | null }> } }
    }
  }
}

/** Devolve true quando o compromisso foi concluído por esta chamada. */
export async function concluirItemDaAgenda(db: unknown, agendaItemId: string | null | undefined): Promise<boolean> {
  if (!agendaItemId) return false
  try {
    const { data, error } = await (db as BancoDaAgenda)
      .from('agenda_items')
      .update({ status: 'concluido' })
      .eq('id', agendaItemId)
      .eq('status', 'pendente')
      .select('id')
    if (error) { console.error('[kanban→agenda] não foi possível dar baixa no compromisso:', error.message); return false }
    return (data?.length ?? 0) > 0
  } catch (e) {
    console.error('[kanban→agenda] não foi possível dar baixa no compromisso:', e)
    return false
  }
}
