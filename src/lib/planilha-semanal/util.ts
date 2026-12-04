// Funções puras da rotina semanal "Analisar tramitação" → PLANILHA SEMANAL: extração de CNJ, janelas de datas,
// prazo estimado e identificador de publicação. Sem rede nem banco: tudo testável.

import { createHash } from 'node:crypto'
import { digitosCnj, formatarCnj } from '@/lib/ingest/planilha-diaria'

export const TITULOS_LISTAS = [
  'Analisar tramitação processos 1',
  'Analisar tramitação processos 2',
  'Analisar tramitação processos 3',
] as const

/** Sem acento, minúsculo e com espaços únicos: compara títulos de evento sem sofrer com digitação. */
export function normalizarTexto(v: string | null | undefined): string {
  return (v ?? '').normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim().toLowerCase()
}

/** A descrição do Google costuma vir com HTML (<br>, &nbsp;): tira as marcações antes de procurar números. */
export function textoPuro(descricao: string | null | undefined): string {
  return (descricao ?? '')
    .replace(/<br\s*\/?>|<\/(p|div|li)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ').replace(/&amp;/gi, '&')
}

// NNNNNNN-DD.AAAA.J.TR.OOOO. Aceita o ponto no lugar do primeiro hífen (erro de digitação que já apareceu nas listas).
const CNJ_RE = /(?<!\d)\d{7}[-.]\d{2}\.\d{4}\.\d\.\d{2}\.\d{4}(?!\d)/g

/** Números CNJ únicos (formatados), na ordem em que aparecem. Protocolos administrativos não têm esse padrão e ficam de fora. */
export function extrairProcessos(texto: string | null | undefined): string[] {
  const achados = new Map<string, string>()
  for (const m of textoPuro(texto).match(CNJ_RE) ?? []) {
    const d = digitosCnj(m)
    if (d) achados.set(d, formatarCnj(d))
  }
  return [...achados.values()]
}

// ── Datas (sempre texto AAAA-MM-DD, sem fuso: evita o dia "escorregar") ──────────────────────────────────────────────

const paraUtc = (iso: string) => new Date(`${iso}T12:00:00Z`)
const paraIso = (d: Date) => d.toISOString().slice(0, 10)
export const somarDias = (iso: string, n: number): string => { const d = paraUtc(iso); d.setUTCDate(d.getUTCDate() + n); return paraIso(d) }
export const diaDaSemana = (iso: string): number => paraUtc(iso).getUTCDay() // 0 = domingo, 1 = segunda

/** Hoje em Brasília como AAAA-MM-DD. */
export function hojeBrasilia(agora: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(agora)
}

/** Data da lista: a própria segunda-feira, ou a segunda-feira mais recente (a rotina pode rodar atrasada, ex.: terça). */
export function segundaDaLista(hoje: string): string {
  const dow = diaDaSemana(hoje)
  return somarDias(hoje, -((dow + 6) % 7))
}

export interface Janelas {
  /** o que se pergunta ao DJEN (30 dias terminando no dia anterior à lista, ou hoje se for antes) */
  consulta: { inicio: string; fim: string }
  /** a "semana anterior" da lista: segunda a domingo */
  semanaAnterior: { inicio: string; fim: string }
  /** o que pode gerar registro nesta rodada */
  criacao: { inicio: string; fim: string }
}

/**
 * Primeira rodada real: só publicações da semana anterior geram registro (as mais antigas viram "marco inicial").
 * Depois: janela de 30 dias, mas nunca antes do marco de início da operação — assim nada anterior à implantação
 * aparece depois como novidade. `marco` = início da semana anterior da primeira rodada real (null na primeira).
 */
export function calcularJanelas(dataLista: string, hoje: string, primeiraRodada: boolean, marco: string | null, diasConsulta = 30): Janelas {
  const fimPlanejado = somarDias(dataLista, -1)
  const fim = fimPlanejado < hoje ? fimPlanejado : hoje
  const inicioConsulta = somarDias(fim, -(diasConsulta - 1))
  const semana = { inicio: somarDias(dataLista, -7), fim: somarDias(dataLista, -1) }
  const criacao = primeiraRodada
    ? { inicio: semana.inicio, fim: fim < semana.fim ? fim : semana.fim }
    : { inicio: marco && marco > inicioConsulta ? marco : inicioConsulta, fim }
  return { consulta: { inicio: inicioConsulta, fim }, semanaAnterior: semana, criacao }
}

// ── Prazo estimado ───────────────────────────────────────────────────────────────────────────────────────────────────

/** Domingo de Páscoa (algoritmo de Meeus/Jones/Butcher). */
function pascoa(ano: number): string {
  const a = ano % 19, b = Math.floor(ano / 100), c = ano % 100
  const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3)
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4
  const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451)
  const mes = Math.floor((h + l - 7 * m + 114) / 31), dia = ((h + l - 7 * m + 114) % 31) + 1
  return `${ano}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`
}

/** Feriados NACIONAIS (não contempla estaduais, municipais nem suspensões de expediente). */
export function feriadosNacionais(ano: number): Set<string> {
  const f = (m: number, d: number) => `${ano}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
  const s = new Set([f(1, 1), f(4, 21), f(5, 1), f(9, 7), f(10, 12), f(11, 2), f(11, 15), f(12, 25), somarDias(pascoa(ano), -2)])
  if (ano >= 2024) s.add(f(11, 20))
  return s
}

/** Dia útil nº `n` depois de `data`, descontando fins de semana e feriados nacionais. É só estimativa: sempre conferir. */
export function prazoEstimado(data: string, diasUteis = 5): string {
  let atual = data
  let contados = 0
  while (contados < diasUteis) {
    atual = somarDias(atual, 1)
    const dow = diaDaSemana(atual)
    if (dow !== 0 && dow !== 6 && !feriadosNacionais(Number(atual.slice(0, 4))).has(atual)) contados++
  }
  return atual
}

export const formatarDataBr = (iso: string): string => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`
export const formatarDiaMes = (iso: string): string => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`

// ── Publicações do DJEN ──────────────────────────────────────────────────────────────────────────────────────────────

export interface PublicacaoDJEN {
  /** identificador único da publicação (id do DJEN ou, na falta, um hash do conteúdo) */
  id: string
  data: string // AAAA-MM-DD
  tipo: string
  orgao: string
  tribunal: string
  /** link público para conferir a publicação */
  link: string
}

export function linkDjen(cnj: string, tribunal: string, data: string): string {
  const d = digitosCnj(cnj) ?? cnj.replace(/\D/g, '')
  return `https://comunica.pje.jus.br/consulta?siglaTribunal=${encodeURIComponent(tribunal)}&dataDisponibilizacaoInicio=${data}&dataDisponibilizacaoFim=${data}&numeroProcesso=${d}`
}

export function idPublicacao(cnj: string, item: Record<string, unknown>): string {
  if (item.id !== undefined && item.id !== null && String(item.id) !== '') return `djen:${String(item.id)}`
  const bruto = [digitosCnj(cnj) ?? cnj, item.data_disponibilizacao, item.tipoComunicacao, item.tipoDocumento, item.nomeOrgao, item.texto].map(v => String(v ?? '')).join('|')
  return `sha256:${createHash('sha256').update(bruto).digest('hex')}`
}

/** Converte um item bruto do DJEN. Sem data de disponibilização não há como contar nada: devolve null. */
export function normalizarPublicacao(cnj: string, item: Record<string, unknown>): PublicacaoDJEN | null {
  const data = String(item.data_disponibilizacao ?? item.datadisponibilizacao ?? '').slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) return null
  const tribunal = String(item.siglaTribunal ?? '').trim()
  return {
    id: idPublicacao(cnj, item),
    data,
    tipo: [item.tipoComunicacao, item.tipoDocumento].map(v => String(v ?? '').trim()).filter(Boolean).join(' — ') || 'Tipo não informado',
    orgao: String(item.nomeOrgao ?? '').trim() || 'Órgão não informado',
    tribunal,
    link: linkDjen(cnj, tribunal, data),
  }
}

/** Nunca deixa endereço, chave ou senha vazar para log, resumo ou cartão. */
export function erroSeguro(e: unknown): string {
  return String(e instanceof Error ? e.message : e)
    .replace(/https?:\/\/\S+/g, '[endereço omitido]')
    .replace(/(token|key|senha|password|secret)=\S+/gi, '$1=[omitido]')
    .slice(0, 300)
}
