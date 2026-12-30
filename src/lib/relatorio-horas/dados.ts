// Relatório de horas por cliente — só HORAS (nunca valores em R$): é o que a equipe toda
// pode emitir e entregar ao cliente. Os valores (valor/hora, total) ficam restritos aos sócios
// e não passam por aqui.

import type { SupabaseClient } from '@supabase/supabase-js'
import { calculateEffectiveMinutes } from '@/lib/agenda-time-entries'
import { todasAsLinhas } from '@/lib/supabase/todas-as-linhas'

export interface LinhaHoras {
  id: string
  inicioEm: string
  data: string            // dd/mm/aaaa (Brasília)
  processo: string | null // nº do processo
  atividade: string
  responsavel: string
  minutos: number
  // Para editar o lançamento na tela de Horas (não vão para o PDF).
  processoId: string | null
  responsavelId: string | null
  observacoes: string | null
  dataISO: string         // AAAA-MM-DD (Brasília)
  usaDuracaoManual: boolean
  horaInicio: string | null // HH:MM (Brasília), só quando o lançamento tem início e fim
  horaFim: string | null
  clienteAtendido: string | null // empresa da hora, quando ela veio porque o cliente é interessado no processo
  repetida: boolean              // parece a mesma hora lançada duas vezes (mesmo dia, tempo e pessoa)
}

export interface RelatorioHoras {
  cliente: string
  de: string              // YYYY-MM-DD
  ate: string             // YYYY-MM-DD
  linhas: LinhaHoras[]
  totalMinutos: number
  repetidas: number
  porResponsavel: { nome: string; minutos: number }[]
}

const FUSO = 'America/Sao_Paulo'

export function dataBR(iso: string): string {
  return new Intl.DateTimeFormat('pt-BR', { timeZone: FUSO, day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(iso))
}

const horaBR = (iso: string) => new Intl.DateTimeFormat('en-GB', { timeZone: FUSO, hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso))
const dataIsoBR = (iso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: FUSO, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso))

export function dataValida(s: string | null | undefined): s is string {
  return !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(new Date(`${s}T12:00:00Z`).getTime())
}

/** Total por pessoa, do maior para o menor. */
export function totaisPorResponsavel(linhas: Pick<LinhaHoras, 'responsavel' | 'minutos'>[]) {
  const mapa = new Map<string, number>()
  for (const l of linhas) mapa.set(l.responsavel, (mapa.get(l.responsavel) ?? 0) + l.minutos)
  return [...mapa.entries()].map(([nome, minutos]) => ({ nome, minutos })).sort((a, b) => b.minutos - a.minutos)
}

/** Marca os pares (uma hora própria e uma de interessado) com mesmo dia, tempo e pessoa; devolve quantos pares. */
function marcarRepetidas(linhas: LinhaHoras[]): number {
  const chave = (l: LinhaHoras) => `${l.dataISO}|${l.minutos}|${l.responsavelId}`
  let pares = 0
  for (const l of linhas.filter(x => x.clienteAtendido)) {
    const par = linhas.find(x => !x.clienteAtendido && !x.repetida && chave(x) === chave(l))
    if (par) { par.repetida = l.repetida = true; pares++ }
  }
  return pares
}

// Só o que usamos do construtor de consultas (os tipos completos do Supabase estouram o TypeScript aqui).
interface Filtravel {
  eq(coluna: string, v: unknown): Filtravel
  neq(coluna: string, v: unknown): Filtravel
  gte(coluna: string, v: unknown): Filtravel
  lte(coluna: string, v: unknown): Filtravel
  order(coluna: string, o: { ascending: boolean }): Filtravel
  range(de: number, ate: number): PromiseLike<{ data: unknown[] | null; error: { message: string } | null }>
}

type EntradaBanco = {
  id: string
  inicio_em: string
  duracao_calculada_minutos: number | null
  duracao_manual_minutos: number | null
  usa_duracao_manual: boolean
  status_cobranca: string
  descricao_atividade: string | null
  criado_por: string | null
  processo_id: string | null
  observacoes: string | null
  fim_em: string | null
  processo: Processo | Processo[] | null
  agenda_item: ItemAgenda | ItemAgenda[] | null
  cliente: { nome: string | null } | { nome: string | null }[] | null
}
type Processo = { numero_processo: string | null }
type ItemAgenda = { titulo: string | null; processo?: Processo | Processo[] | null }

const um = <T,>(v: T | T[] | null): T | null => (Array.isArray(v) ? v[0] ?? null : v)

const COLUNAS = 'id, inicio_em, duracao_calculada_minutos, duracao_manual_minutos, usa_duracao_manual, status_cobranca, descricao_atividade, criado_por, processo_id, observacoes, fim_em, processo:processos(numero_processo), agenda_item:agenda_items(titulo, processo:processos(numero_processo)), cliente:clientes(nome)'

/**
 * Horas COBRÁVEIS do cliente no período (data do início do trabalho, horário de Brasília), somadas
 * às dos processos em que ele é só interessado (função horas_do_interessado no banco).
 * Não seleciona nenhuma coluna de valor.
 */
export async function buscarHoras(
  supabase: SupabaseClient,
  p: { clienteId: string; de: string; ate: string; incluirInteressado?: boolean },
): Promise<RelatorioHoras> {
  const { data: cliente } = await supabase.from('clientes').select('nome').eq('id', p.clienteId).maybeSingle()

  const doPeriodo = (q: unknown) => (q as Filtravel)
    .eq('cobravel', true)
    .neq('status_cobranca', 'nao_faturavel')
    .gte('inicio_em', `${p.de}T00:00:00-03:00`)
    .lte('inicio_em', `${p.ate}T23:59:59.999-03:00`)
    .order('inicio_em', { ascending: true })
    .order('id', { ascending: true })

  const proprias = await todasAsLinhas((de, ate) =>
    doPeriodo(supabase.from('agenda_time_entries').select(COLUNAS).eq('cliente_id', p.clienteId)).range(de, ate))
  const deInteressado = p.incluirInteressado === false ? [] : await todasAsLinhas((de, ate) =>
    doPeriodo(supabase.rpc('horas_do_interessado', { p_cliente: p.clienteId }).select(COLUNAS)).range(de, ate))

  const { data: equipe } = await supabase.rpc('perfis_equipe')
  const nomes = new Map(((equipe ?? []) as { id: string; nome: string }[]).map(e => [e.id, e.nome]))

  const montar = (e: EntradaBanco, deOutro: boolean): LinhaHoras => ({
      id: e.id,
      inicioEm: e.inicio_em,
      data: dataBR(e.inicio_em),
      processo: um(e.processo)?.numero_processo ?? um(um(e.agenda_item)?.processo ?? null)?.numero_processo ?? null,
      atividade: (e.descricao_atividade?.trim() || um(e.agenda_item)?.titulo?.trim() || 'Atividade'),
      responsavel: (e.criado_por && nomes.get(e.criado_por)) || '—',
      minutos: calculateEffectiveMinutes(e) ?? 0,
      processoId: e.processo_id,
      responsavelId: e.criado_por,
      observacoes: e.observacoes,
      dataISO: dataIsoBR(e.inicio_em),
      usaDuracaoManual: e.usa_duracao_manual,
      horaInicio: !e.usa_duracao_manual && e.fim_em ? horaBR(e.inicio_em) : null,
      horaFim: !e.usa_duracao_manual && e.fim_em ? horaBR(e.fim_em) : null,
      clienteAtendido: deOutro ? um(e.cliente)?.nome ?? 'Outro cliente' : null,
      repetida: false,
  })
  const linhas = [
    ...(proprias as unknown as EntradaBanco[]).map(e => montar(e, false)),
    ...(deInteressado as unknown as EntradaBanco[]).map(e => montar(e, true)),
  ]
    .filter(l => l.minutos > 0)
    .sort((a, b) => a.inicioEm.localeCompare(b.inicioEm) || a.id.localeCompare(b.id))
  const repetidas = marcarRepetidas(linhas)

  return {
    cliente: cliente?.nome ?? 'Cliente',
    de: p.de,
    ate: p.ate,
    linhas,
    totalMinutos: linhas.reduce((s, l) => s + l.minutos, 0),
    repetidas,
    porResponsavel: totaisPorResponsavel(linhas),
  }
}
