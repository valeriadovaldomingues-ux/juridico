// A linha inteira da lista abre o processo. Esta regra diz o que cada clique faz, sem atrapalhar
// quem quer abrir em outra aba ou só selecionar o número do processo para copiar.
export interface CliqueNaLinha {
  button: number
  metaKey: boolean
  ctrlKey: boolean
  shiftKey: boolean
  /** Clicou num link ou botão da própria linha. */
  sobreControle: boolean
  textoSelecionado: string
}

export function acaoDoClique(c: CliqueNaLinha): 'abrir' | 'nova-aba' | 'nada' {
  if (c.sobreControle || c.textoSelecionado || c.button > 1) return 'nada'
  return c.button === 1 || c.metaKey || c.ctrlKey || c.shiftKey ? 'nova-aba' : 'abrir'
}
