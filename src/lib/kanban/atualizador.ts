// Atualização "ao vivo" do quadro: junta avisos seguidos (vários cartões mexidos de uma vez) em uma só
// atualização, espera a pessoa terminar de editar/arrastar, e nunca deixa um erro de rede derrubar o quadro.

export interface OpcoesAtualizador {
  /** Busca os cartões de novo e atualiza a tela. */
  executar: () => Promise<void>
  /** true enquanto a pessoa edita, arrasta ou acabou de mexer num cartão: atualizar agora faria o cartão "pular". */
  pausado: () => boolean
  /** Espera depois do último aviso (junta avisos seguidos). */
  esperaMs: number
  /** Quando está pausado, tenta de novo depois desse tempo. */
  novaTentativaMs: number
}

export function criarAtualizador({ executar, pausado, esperaMs, novaTentativaMs }: OpcoesAtualizador) {
  let relogio: ReturnType<typeof setTimeout> | null = null
  let rodando = false
  let pediuDeNovo = false
  let parado = false

  function agendar(ms: number) {
    if (parado) return
    if (relogio) clearTimeout(relogio)
    relogio = setTimeout(tentar, ms)
  }

  async function tentar() {
    relogio = null
    if (parado) return
    if (rodando) { pediuDeNovo = true; return }
    if (pausado()) { agendar(novaTentativaMs); return }
    rodando = true
    try {
      await executar()
    } catch {
      // a próxima atualização tenta de novo
    } finally {
      rodando = false
      if (pediuDeNovo && !parado) { pediuDeNovo = false; agendar(esperaMs) }
    }
  }

  return {
    /** Avisa que algo mudou (ou que é hora de conferir). */
    pedir() {
      if (parado) return
      if (rodando) { pediuDeNovo = true; return }
      agendar(esperaMs)
    },
    parar() {
      parado = true
      if (relogio) clearTimeout(relogio)
      relogio = null
    },
  }
}
