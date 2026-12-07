// Registros de programa de computador no INPI. Separado das marcas: não há classe de Nice, decênio nem alerta de renovação.
// Cada data é o que consta no documento: nenhuma é calculada ou preenchida a partir de outra.

import type { InpiProcesso, InpiStatus } from '@/types/inpi'

export const TIPO_SOFTWARE = 'programa_computador' as const

/** "Registrado" é gravado como 'concedido' (situação que a tabela já aceita). */
export const SITUACAO_SOFTWARE = {
  em_andamento: 'Em andamento',
  concedido:    'Registrado',
  indeferido:   'Indeferido',
  arquivado:    'Arquivado',
} as const satisfies Partial<Record<InpiStatus, string>>

export type SituacaoSoftware = keyof typeof SITUACAO_SOFTWARE

export const CERTIFICADO_MAX_BYTES = 4 * 1024 * 1024 // a hospedagem recusa envios maiores que isso

export const PASTA_CERTIFICADOS = 'inpi-software'

/**
 * O arquivo só é entregue ou apagado se estiver na pasta DESTE registro, no formato que o próprio sistema grava
 * (pasta/registro/ano/mês/dia/uuid-nome). O caminho vem do banco e o acesso ao armazenamento é privilegiado:
 * sem barras extras nem trechos ".." que levem a outro arquivo.
 */
export function certificadoDoRegistro(caminho: string | null | undefined, id: string): caminho is string {
  if (!caminho || !/^[0-9a-f-]{36}$/i.test(id)) return false
  return new RegExp(`^${PASTA_CERTIFICADOS}/${id}/\\d{4}/\\d{2}/\\d{2}/[0-9a-f-]{36}-[A-Za-z0-9._-]+$`, 'i').test(caminho)
}

/** Chave para comparar números: ignora pontuação, espaços, maiúsculas e o prefixo "BR". Igual ao índice do banco. */
export const chaveNumeroSoftware = (numero: string) => numero.toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^BR/, '')

const TEXTOS = {
  titulares: 600, autores: 600, versao: 60, linguagens: 300, hash_algoritmo: 40, hash_resumo: 300, observacoes: 4000,
} as const
export const DATAS_SOFTWARE = ['data_criacao', 'data_deposito', 'data_publicacao', 'data_certificado'] as const

export type DadosSoftware = {
  titulo: string
  numero_processo: string
  status: SituacaoSoftware
  cliente_id: string | null
} & Record<keyof typeof TEXTOS | (typeof DATAS_SOFTWARE)[number], string | null>

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function dataValida(v: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false
  const d = new Date(`${v}T12:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(v)
}

export function validarSoftware(corpo: unknown): { dados: DadosSoftware } | { erro: string } {
  const c = (corpo ?? {}) as Record<string, unknown>
  const texto = (k: string) => (typeof c[k] === 'string' ? (c[k] as string).trim() : '')

  const titulo = texto('titulo').slice(0, 300)
  if (!titulo) return { erro: 'Informe o título do programa.' }
  const numero = texto('numero_processo').slice(0, 40)
  if (!numero) return { erro: 'Informe o número do processo no INPI.' }
  if (!/^[A-Za-z0-9 ./-]+$/.test(numero) || chaveNumeroSoftware(numero).length < 6) return { erro: 'Número do processo inválido. Ex.: BR512026010305-3' }
  const status = texto('status') || 'em_andamento'
  if (!(status in SITUACAO_SOFTWARE)) return { erro: 'Situação inválida.' }
  const cliente = texto('cliente_id')
  if (cliente && !UUID.test(cliente)) return { erro: 'Cliente inválido.' }

  const dados = { titulo, numero_processo: numero, status, cliente_id: cliente || null } as DadosSoftware
  for (const [k, max] of Object.entries(TEXTOS)) dados[k as keyof typeof TEXTOS] = texto(k).slice(0, max) || null
  for (const k of DATAS_SOFTWARE) {
    const v = texto(k)
    if (v && !dataValida(v)) return { erro: 'Há uma data inválida no cadastro.' }
    dados[k] = v || null
  }
  return { dados }
}

const semAcento = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

/** Busca por título, número (com qualquer pontuação), titular ou cliente. */
export function buscarSoftware(lista: InpiProcesso[], busca: string): InpiProcesso[] {
  const termo = semAcento(busca.trim())
  if (!termo) return lista
  const chave = chaveNumeroSoftware(busca)
  return lista.filter(p =>
    semAcento(`${p.titulo} ${p.numero_processo} ${p.titulares ?? ''} ${p.cliente?.nome ?? ''}`).includes(termo)
    || (/\d{4}/.test(chave) && chaveNumeroSoftware(p.numero_processo).includes(chave)),
  )
}
