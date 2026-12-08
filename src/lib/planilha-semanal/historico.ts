// "Este processo passou pela PLANILHA DIÁRIA?" — a resposta vem do próprio cartão da diária: vale o número do processo
// E a data de disponibilização da publicação, em qualquer coluna e mesmo arquivado (o cartão sai da diária quando
// alguém o pega para tratar). Cartão do processo sem data (renomeado, feito à mão) não prova nada, mas é devolvido
// para pedir conferência. Puro: recebe o cartão já lido do banco ou do Trello.

import { digitosCnj } from '@/lib/ingest/planilha-diaria'
import { extrairProcessos } from './util'

export interface CartaoBruto {
  titulo: string
  descricao: string | null
  coluna: string | null
  arquivado: boolean
  criadoEm: string
  /** chave "processo:data" dos cartões que a coleta grava direto no Kanban */
  chaveIngest?: string | null
}

export interface CartaoDiaria {
  /** número do processo, só dígitos */
  cnj: string
  /** data de disponibilização tratada pelo cartão (AAAA-MM-DD); null = o cartão não diz */
  publicacao: string | null
  /** dia em que o cartão entrou na diária (ou, sem essa informação, em que nasceu) */
  entrada: string
}

const diaBrasilia = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' })

// Cartões que falam do processo mas não são a diária: os da própria planilha semanal e os importados do Excel.
const OUTRA_ORIGEM = /AUTOMACAO_(PUBLICACOES|FALHA|BLOQUEIO)=|automa[çc][ãa]o da PLANILHA SEMANAL|excel-visible-|casos vis[ií]veis da planilha semanal/i
const TITULO_SEMANAL = /(NA DI[AÁ]RIA|CONSULTA N[AÃ]O CONCLU[IÍ]DA|CONSULTA AO DJEN INTERROMPIDA)/i

/** Data "dd/mm" do título; o ano é o do cartão, ou o anterior quando isso daria uma data no futuro. */
function dataDoTitulo(titulo: string, criado: string): string | null {
  const m = /PUBLICA[ÇC][ÃA]O DJEN\s+(\d{2})\/(\d{2})/i.exec(titulo)
  if (!m) return null
  const ano = Number(criado.slice(0, 4))
  const data = `${ano}-${m[2]}-${m[1]}`
  return data > criado ? `${ano - 1}-${m[2]}-${m[1]}` : data
}

export function lerCartaoDiaria(c: CartaoBruto): CartaoDiaria | null {
  const descricao = c.descricao ?? ''
  const daColeta = /Criado automaticamente pela Planilha Di[aá]ria/i.test(descricao)
  const chave = /^(\d{20}):(\d{4}-\d{2}-\d{2})$/.exec(c.chaveIngest ?? '')
  if (!daColeta && !chave) {
    if (OUTRA_ORIGEM.test(descricao) || TITULO_SEMANAL.test(c.titulo) || /^\s*planilha semanal\s*$/i.test(c.coluna ?? '')) return null
  }
  const cnj = chave?.[1] ?? digitosCnj(extrairProcessos(c.titulo)[0] ?? /N[uú]mero CNJ:\**\s*([\d.-]+)/i.exec(descricao)?.[1])
  if (!cnj) return null
  const criado = diaBrasilia(c.criadoEm)
  const publicacao = chave?.[2]
    ?? /Data de disponibiliza[çc][ãa]o:\**\s*(\d{4}-\d{2}-\d{2})/i.exec(descricao)?.[1]
    ?? dataDoTitulo(c.titulo, criado)
  const entrou = /Planilha Di[aá]ria[^\n]*?\bem (\d{2})\/(\d{2})\/(\d{4})/i.exec(descricao)
  return { cnj, publicacao, entrada: entrou ? `${entrou[3]}-${entrou[2]}-${entrou[1]}` : criado }
}
