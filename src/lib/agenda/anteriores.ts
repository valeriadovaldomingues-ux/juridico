// A lista da Agenda abre de hoje em diante (pedido da Valéria, 08/12/2026): o que é anterior fica escondido, nunca
// apagado — as horas lançadas dependem desses compromissos. Quem busca ou filtra continua achando tudo.

interface Datado { data_inicio: string; data_fim?: string | null; prazo_final?: string | null; status: string }

export function ehAnterior(item: Datado, hoje: string): boolean {
  return [item.data_inicio, item.data_fim, item.prazo_final].every(d => !d || d < hoje)
}

export interface FiltrosLista { mostrar: boolean; busca: string; processo: string; de: string; ate: string; status: string }

export function separarAnteriores<T extends Datado>(itens: T[], hoje: string, f: FiltrosLista) {
  const procurando = !!(f.busca || f.processo || f.de || f.ate) || f.status === 'concluido' || f.status === 'cancelado'
  const antigos = procurando ? [] : itens.filter(i => ehAnterior(i, hoje))
  return {
    visiveis: f.mostrar || !antigos.length ? itens : itens.filter(i => !ehAnterior(i, hoje)),
    anteriores: antigos.length,
    /** anteriores que ninguém marcou como feitos: continuam sendo avisados na tela */
    semBaixa: antigos.filter(i => i.status === 'pendente').length,
  }
}
