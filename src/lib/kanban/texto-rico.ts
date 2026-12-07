// Formatação mínima do que vem do Trello (negrito e links). Devolve pedaços para o React desenhar: nunca HTML cru.
export type Parte =
  | { tipo: 'texto'; texto: string }
  | { tipo: 'forte'; texto: string }
  | { tipo: 'link'; texto: string; href: string }

const MARCAS = /\*\*([^*\n][^\n]*?)\*\*|\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)[^)\n]*\)|(https?:\/\/[^\s<>()[\]"]*[^\s<>()[\]".,;:!?])/g

export function partesDoTexto(texto: string): Parte[] {
  const partes: Parte[] = []
  let fim = 0
  for (const m of texto.matchAll(MARCAS)) {
    if (m.index > fim) partes.push({ tipo: 'texto', texto: texto.slice(fim, m.index) })
    if (m[1] !== undefined) partes.push({ tipo: 'forte', texto: m[1] })
    else if (m[2] !== undefined) partes.push({ tipo: 'link', texto: m[2], href: m[3] })
    else partes.push({ tipo: 'link', texto: m[4], href: m[4] })
    fim = m.index + m[0].length
  }
  if (fim < texto.length) partes.push({ tipo: 'texto', texto: texto.slice(fim) })
  return partes
}
