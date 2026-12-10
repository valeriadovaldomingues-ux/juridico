// A marca "[registrado via Claude por Fulana]" mostra que o registro veio do conector. Ela vai UMA vez, no fim da descrição.
// Ao editar uma descrição o Claude costuma devolver o texto que leu, que já traz a marca: sem tratar isso ela se repetia a cada edição.

const MARCA = /\[registrado via Claude por [^\]\n]*\]/gi

export const marcaDe = (nome: string) => `[registrado via Claude por ${nome}]`

/**
 * Texto novo da descrição já com a marca, uma só. Tira do texto qualquer marca que tenha vindo junto; se o compromisso já
 * tinha uma marca (de quem o criou), mantém essa; senão põe a de quem está editando.
 */
export function descricaoComMarca(textoNovo: string, descricaoAtual: string | null | undefined, nome: string): string {
  const limpo = textoNovo.replace(MARCA, '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').replace(/ {2,}/g, ' ').trim()
  const marca = (descricaoAtual ?? '').match(MARCA)?.[0] ?? marcaDe(nome)
  return limpo ? `${limpo}\n\n${marca}` : marca
}
