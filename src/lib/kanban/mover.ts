// Mover um cartão onde a pessoa quiser (ordem manual). Lógica pura: sem banco, rede ou React.
//
// A coluna é sempre a lista NA ORDEM EM QUE APARECE na tela. Ao soltar um cartão, ele entra na posição
// escolhida e a coluna é renumerada 0..n-1; só os cartões cujo número mudou são gravados.

export interface CartaoNaColuna { id: string; ordem: number }
export interface NovaOrdem { id: string; ordem: number }

/**
 * Onde o cartão deve ficar: `sobreId` é o cartão sobre o qual foi solto (null = área vazia/fim da coluna).
 * Dentro da mesma coluna, arrastar para baixo põe o cartão DEPOIS do alvo e para cima, ANTES (como o dnd-kit mostra).
 * Devolve as novas ordens da coluna de destino (só as que mudaram; o cartão movido vem sempre que mudou de lugar).
 */
export function calcularOrdens(entrada: { cartaoId: string; coluna: CartaoNaColuna[]; sobreId: string | null }): NovaOrdem[] {
  const { cartaoId, coluna, sobreId } = entrada
  const origem = coluna.findIndex(c => c.id === cartaoId)
  const semCartao = coluna.filter(c => c.id !== cartaoId)

  let destino = semCartao.length // fim da coluna
  if (sobreId === cartaoId && origem >= 0) destino = origem // soltou no mesmo lugar
  else if (sobreId) {
    const idxSobre = semCartao.findIndex(c => c.id === sobreId)
    if (idxSobre >= 0) {
      const sobreNaOrigem = coluna.findIndex(c => c.id === sobreId)
      destino = origem >= 0 && origem < sobreNaOrigem ? idxSobre + 1 : idxSobre
    }
  }

  const nova = [...semCartao.slice(0, destino), coluna.find(c => c.id === cartaoId) ?? { id: cartaoId, ordem: Number.NaN }, ...semCartao.slice(destino)]
  const mudancas: NovaOrdem[] = []
  nova.forEach((c, i) => { if (c.ordem !== i) mudancas.push({ id: c.id, ordem: i }) })
  return mudancas
}

/** Aplica as novas ordens numa lista de cartões (para atualizar a tela na hora). */
export function aplicarOrdens<T extends { id: string; ordem: number }>(cartoes: T[], mudancas: NovaOrdem[]): T[] {
  if (mudancas.length === 0) return cartoes
  const porId = new Map(mudancas.map(m => [m.id, m.ordem]))
  return cartoes.map(c => (porId.has(c.id) ? { ...c, ordem: porId.get(c.id) as number } : c))
}

/** Em que coluna do Quadro do Escritório o cartão aparece: a pessoa, a lista do Trello (sem dono) ou "sem responsável". */
export function chaveColuna(t: { responsavel_id?: string | null; trello_list_id?: string | null; trello_list_nome?: string | null }): string {
  if (t.responsavel_id) return t.responsavel_id
  if (t.trello_list_id && t.trello_list_nome) return `__list__${t.trello_list_id}`
  return '__unassigned__'
}
