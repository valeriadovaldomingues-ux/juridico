// Excluir um card do Kanban apaga de vez: o banco leva junto histórico, comentários,
// anexos e etiquetas dele. Por isso a lixeira sempre pergunta antes.
// (Para só tirar o card do quadro, o caminho é "Arquivar", que dá para desfazer.)

const LIMITE_TITULO = 120

export function mensagemExclusao(titulo: string): string {
  const limpo = titulo.trim()
  const nome = limpo === ''
    ? 'este card'
    : `"${limpo.length > LIMITE_TITULO ? `${limpo.slice(0, LIMITE_TITULO)}…` : limpo}"`
  return `Tem certeza que quer excluir ${nome}?\n\nNão dá para desfazer: o histórico, os comentários e os anexos dele também são apagados.`
}

/**
 * Pergunta e devolve true só se a pessoa confirmar. Sem janela de confirmação
 * disponível (ex.: renderização no servidor), não exclui.
 */
export function confirmarExclusao(
  titulo: string,
  confirmar: ((mensagem: string) => boolean) | undefined,
): boolean {
  if (!confirmar) return false
  return confirmar(mensagemExclusao(titulo))
}
