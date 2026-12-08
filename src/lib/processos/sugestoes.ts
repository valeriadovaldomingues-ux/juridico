// Sugestões de nomes (cliente, parte contrária, envolvido) enquanto se digita na busca de processos.

export type PapelNome = 'cliente' | 'contraria' | 'envolvido'

export interface SugestaoNome {
  nome: string
  papeis: PapelNome[]
  processos: number
}

const ROTULOS: Record<PapelNome, string> = { cliente: 'Cliente', contraria: 'Parte contrária', envolvido: 'Envolvido' }

export function rotuloPapeis(papeis: PapelNome[]) {
  return (Object.keys(ROTULOS) as PapelNome[]).filter(p => papeis.includes(p)).map(p => ROTULOS[p]).join(' · ')
}

const semAcento = (c: string) => c.normalize('NFD')[0].toLowerCase()

/** Divide o nome em [antes, trecho digitado, depois], ignorando acento e preferindo começo de palavra. */
export function destacarTrecho(nome: string, digitado: string): [string, string, string] {
  const letras = Array.from(nome)
  const base = letras.map(semAcento).join('')
  const alvo = Array.from(digitado.trim()).map(semAcento).join('')
  let achado = -1
  for (let i = base.indexOf(alvo); alvo && i >= 0; i = base.indexOf(alvo, i + 1)) {
    if (achado < 0) achado = i
    if (i === 0 || !/[a-z0-9]/.test(base[i - 1])) { achado = i; break }
  }
  if (achado < 0) return [nome, '', '']
  const fim = achado + alvo.length
  return [letras.slice(0, achado).join(''), letras.slice(achado, fim).join(''), letras.slice(fim).join('')]
}
