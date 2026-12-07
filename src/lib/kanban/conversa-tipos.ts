// Tipos e limites usados também no navegador (sem dependências de servidor).
export const MAX_BYTES = 50 * 1024 * 1024
export const MAX_TEXTO = 20000

export interface Comentario {
  id: string
  autor_id: string | null
  autor_nome: string
  texto: string
  origem: 'pedv' | 'trello'
  criado_em: string
}

export interface Anexo {
  id: string
  autor_id: string | null
  autor_nome: string
  nome: string
  tamanho: number | null
  origem: 'pedv' | 'trello'
  criado_em: string
  /** false = é só um link (veio do Trello sem arquivo copiado) */
  temArquivo: boolean
}
