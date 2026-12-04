// Consulta de UM processo ao DJEN (API pública), com tentativas, espera progressiva e respeito ao Retry-After.
// "Consulta com falha" nunca vira "sem publicação": devolve `erro` e quem chama decide (ver rotina.ts).

import { normalizarPublicacao, erroSeguro, type PublicacaoDJEN } from './util'
import { digitosCnj } from '@/lib/ingest/planilha-diaria'

export const DJEN_URL = 'https://comunicaapi.pje.jus.br/api/v1/comunicacao'

export interface ResultadoConsulta {
  publicacoes: PublicacaoDJEN[]
  erro: string | null
  tentativas: number
  /** 403 do WAF: o ambiente inteiro está bloqueado, não só este processo */
  bloqueio?: boolean
  /** parou por falta de tempo da execução (não é falha do processo: deve ser tentado de novo) */
  interrompida?: boolean
}

export interface OpcoesConsulta {
  maxTentativas?: number
  fetchFn?: typeof fetch
  dormir?: (ms: number) => Promise<void>
  timeoutMs?: number
  /** instante (ms) a partir do qual não vale mais esperar/tentar */
  limiteAte?: number
}

const dormirPadrao = (ms: number) => new Promise<void>(r => setTimeout(r, ms))

export async function consultarProcesso(cnj: string, inicio: string, fim: string, op: OpcoesConsulta = {}): Promise<ResultadoConsulta> {
  const { maxTentativas = 5, fetchFn = fetch, dormir = dormirPadrao, timeoutMs = 25_000, limiteAte = Infinity } = op
  const numero = digitosCnj(cnj)
  if (!numero) return { publicacoes: [], erro: 'Número CNJ inválido', tentativas: 0 }
  const url = `${DJEN_URL}?${new URLSearchParams({ numeroProcesso: numero, dataInicio: inicio, dataFim: fim, itensPorPagina: '100' })}`

  let ultimoErro = 'falha desconhecida'
  let bloqueio = false
  let feitas = 0
  for (let tentativa = 1; tentativa <= maxTentativas; tentativa++) {
    feitas = tentativa
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), timeoutMs)
    try {
      const res = await fetchFn(url, { signal: ctrl.signal, headers: { 'User-Agent': 'Mozilla/5.0 (compatible; monitoramento-juridico/1.0)', Accept: 'application/json' } })
      if (res.status === 429) {
        const pedido = Number(res.headers.get('retry-after'))
        const espera = Number.isFinite(pedido) && pedido > 0 ? Math.min(pedido, 60) : Math.min(60, tentativa * 8)
        ultimoErro = `DJEN limitou as consultas (HTTP 429); espera de ${espera}s`
        if (tentativa < maxTentativas) {
          if (Date.now() + espera * 1000 > limiteAte) return { publicacoes: [], erro: ultimoErro, tentativas: feitas, interrompida: true }
          await dormir(espera * 1000)
        }
        continue
      }
      if (res.status === 403) { bloqueio = true; ultimoErro = 'DJEN recusou a requisição deste ambiente (HTTP 403)'; break }
      if (!res.ok) throw new Error(`DJEN respondeu HTTP ${res.status}`)
      const corpo = await res.json() as { status?: string; items?: Record<string, unknown>[] }
      if (corpo.status && corpo.status !== 'success') throw new Error(`status inesperado do DJEN: ${corpo.status}`)
      // A API pode devolver o histórico inteiro mesmo recebendo datas: filtra de novo aqui.
      const vistos = new Set<string>()
      const publicacoes: PublicacaoDJEN[] = []
      for (const item of corpo.items ?? []) {
        const p = normalizarPublicacao(cnj, item)
        if (!p || p.data < inicio || p.data > fim || vistos.has(p.id)) continue
        vistos.add(p.id)
        publicacoes.push(p)
      }
      publicacoes.sort((a, b) => a.data.localeCompare(b.data) || a.id.localeCompare(b.id))
      return { publicacoes, erro: null, tentativas: tentativa }
    } catch (e) {
      ultimoErro = erroSeguro(e)
      if (tentativa < maxTentativas) {
        const espera = Math.min(45, tentativa * 4) * 1000
        if (Date.now() + espera > limiteAte) return { publicacoes: [], erro: ultimoErro, tentativas: feitas, interrompida: true }
        await dormir(espera)
      }
    } finally {
      clearTimeout(timer)
    }
  }
  return { publicacoes: [], erro: ultimoErro, tentativas: feitas, ...(bloqueio ? { bloqueio: true } : {}) }
}
