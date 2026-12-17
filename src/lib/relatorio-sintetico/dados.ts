// Relatório sintético de processos EM NOME DE UMA PESSOA (ex.: José Silvestre, que é parte em processos de várias empresas).
// Reúne os processos em que a pessoa está ligada como parte (partes_processo.pessoa_id) e os processos do cliente de mesmo nome,
// com dados do processo, partes e andamentos. Só leitura; não traz valores de honorários.

import { STATUS_FORA_DO_ACOMPANHAMENTO } from '@/lib/processo-status'
import type { SupabaseClient } from '@supabase/supabase-js'
import { calculateEffectiveMinutes } from '@/lib/agenda-time-entries'

export interface ParteRel { nome: string; tipo: string; qualificacao: string | null }
export interface AndamentoRel { data: string; tipo: string; descricao: string }
export interface ProcessoRel {
  id: string
  numero: string
  titulo: string
  area: string
  status: string
  fase: string | null
  tribunal: string | null
  vara: string | null
  comarca: string | null
  classe: string | null
  valorCausa: number | null
  distribuicao: string | null // dd/mm/aaaa
  advogado: string | null
  cliente: string | null
  qualificacaoDaPessoa: string | null
  contrario: string | null
  partes: ParteRel[]
  andamentos: AndamentoRel[] // do mais recente para o mais antigo
  /** O que está sendo feito no processo. Só vem nos relatórios internos; o do Portal do Cliente nunca preenche. */
  trabalho?: { emAberto: TrabalhoRel[]; concluidos: TrabalhoRel[] }
}
/** Prazo, audiência ou tarefa ligada ao processo (Agenda e quadro de tarefas). */
export interface TrabalhoRel { tipo: string; titulo: string; data: string | null; dataIso: string | null; responsavel: string | null }
/** Consultoria da empresa no relatório: sem valores em dinheiro (só o tempo). */
export interface ConsultoriaRel {
  titulo: string
  situacao: string
  area: string | null
  dataPedido: string // dd/mm/aaaa
  responsavel: string | null
  minutos: number
  descricao: string | null
}
export interface RelatorioSintetico { pessoa: string; processos: ProcessoRel[]; emitidoEm: Date; consultorias?: ConsultoriaRel[] }

const TIPOS_PARTE: Record<string, string> = { autor: 'Autor', reu: 'Réu', terceiro: 'Terceiro', outro: 'Cliente' }
const TIPOS_ANDAMENTO: Record<string, string> = {
  peticao: 'Petição', decisao: 'Decisão', despacho: 'Despacho', audiencia: 'Audiência', prazo: 'Prazo', publicacao: 'Publicação',
  juntada: 'Juntada', contato_cliente: 'Contato com cliente', observacao: 'Andamento', documento: 'Documento', outro: 'Andamento',
}

export const brData = (iso: string | null | undefined) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? '')
  return m ? `${m[3]}/${m[2]}/${m[1]}` : ''
}

/** Qualificação da pessoa (Autor, Réu, Representante…) guardada no vínculo: "[... qualificação: Reu]". */
export function qualificacaoDoVinculo(observacoes: string | null | undefined): string | null {
  const m = /qualifica[cç][aã]o:\s*([^\]]+)\]/i.exec(observacoes ?? '')
  const q = m?.[1]?.trim()
  return q && q !== '-' ? q : null
}

/** Processos importados antes dos andamentos viraram texto em observações: "Último andamento: 03/12/2024 — Tipo — texto". */
export function ultimoAndamentoDasObservacoes(observacoes: string | null | undefined): AndamentoRel | null {
  const m = /[ÚU]ltimo andamento:\s*(\d{2})\/(\d{2})\/(\d{4})\s*[—-]\s*([\s\S]+?)(?:\n\n---|\n\n|$)/i.exec(observacoes ?? '')
  if (!m) return null
  return { data: `${m[1]}/${m[2]}/${m[3]}`, tipo: 'Andamento', descricao: m[4].trim() }
}

const em = <T,>(lista: T[], n: number) => Array.from({ length: Math.ceil(lista.length / n) }, (_, i) => lista.slice(i * n, i * n + n))

async function todasAsLinhas<T>(montar: (de: number, ate: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const tudo: T[] = []
  for (let de = 0; ; de += 1000) {
    const { data, error } = await montar(de, de + 999)
    if (error) throw new Error(error.message)
    tudo.push(...(data ?? []))
    if (!data || data.length < 1000) break
  }
  return tudo
}

/** Pessoas ligadas a processos como parte representada (tipo "outro"), com a contagem de processos. */
export async function listarPessoasComProcessos(supabase: SupabaseClient): Promise<{ id: string; nome: string; processos: number }[]> {
  const linhas = await todasAsLinhas<{ pessoa_id: string | null; pessoa_nome: string }>((de, ate) =>
    supabase.from('partes_processo').select('pessoa_id, pessoa_nome').eq('tipo_parte', 'outro').not('pessoa_id', 'is', null).range(de, ate))
  const mapa = new Map<string, { id: string; nome: string; processos: number }>()
  for (const l of linhas) {
    if (!l.pessoa_id) continue
    const atual = mapa.get(l.pessoa_id) ?? { id: l.pessoa_id, nome: l.pessoa_nome, processos: 0 }
    atual.processos += 1
    mapa.set(l.pessoa_id, atual)
  }
  return [...mapa.values()].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
}

export async function montarRelatorioSintetico(supabase: SupabaseClient, pessoaId: string, agora = new Date()): Promise<RelatorioSintetico | null> {
  const { data: pessoa } = await supabase.from('pessoas').select('id, nome').eq('id', pessoaId).maybeSingle()
  if (!pessoa) return null

  const vinculos = await todasAsLinhas<{ processo_id: string; observacoes: string | null }>((de, ate) =>
    supabase.from('partes_processo').select('processo_id, observacoes').eq('pessoa_id', pessoaId).range(de, ate))
  const qualificacaoPorProcesso = new Map(vinculos.map(v => [v.processo_id, qualificacaoDoVinculo(v.observacoes)]))

  // Processos do cadastro de cliente com o mesmo nome (a pessoa também pode ser cliente direta).
  const { data: clientesMesmoNome } = await supabase.from('clientes').select('id').ilike('nome', pessoa.nome)
  const clienteIds = (clientesMesmoNome ?? []).map(c => c.id as string)
  const doCliente = clienteIds.length
    ? await todasAsLinhas<{ id: string }>((de, ate) => supabase.from('processos').select('id').in('cliente_id', clienteIds).range(de, ate))
    : []

  const ids = [...new Set([...qualificacaoPorProcesso.keys(), ...doCliente.map(p => p.id)])]
  return { pessoa: pessoa.nome, processos: await montarProcessosRel(supabase, ids, qualificacaoPorProcesso), emitidoEm: agora }
}

/** Relatório sintético de uma EMPRESA (cadastro de cliente): todos os processos em que ela é a cliente. */
export async function montarRelatorioSinteticoDaEmpresa(supabase: SupabaseClient, clienteId: string, agora = new Date()): Promise<RelatorioSintetico | null> {
  const { data: cliente } = await supabase.from('clientes').select('id, nome').eq('id', clienteId).maybeSingle()
  if (!cliente) return null
  const doCliente = await todasAsLinhas<{ id: string }>((de, ate) => supabase.from('processos').select('id').eq('cliente_id', clienteId).range(de, ate))
  const processos = await montarProcessosRel(supabase, doCliente.map(p => p.id), new Map())
  return { pessoa: cliente.nome as string, processos, consultorias: await consultoriasDaEmpresa(supabase, clienteId), emitidoEm: agora }
}

const SITUACAO_CONSULTORIA: Record<string, string> = { em_andamento: 'Em andamento', aguardando_cliente: 'Aguardando cliente', concluida: 'Concluída', arquivada: 'Arquivada' }

/** Consultorias da empresa (as arquivadas ficam de fora), da mais nova para a mais antiga, com o tempo lançado em cada uma. */
async function consultoriasDaEmpresa(supabase: SupabaseClient, clienteId: string): Promise<ConsultoriaRel[]> {
  const linhas = (await todasAsLinhas<{ id: string; titulo: string; area: string | null; status: string; descricao: string | null; responsavel_id: string | null; data_pedido: string }>((de, ate) =>
    supabase.from('consultorias').select('id, titulo, area, status, descricao, responsavel_id, data_pedido').eq('cliente_id', clienteId).range(de, ate)))
    .filter(c => c.status !== 'arquivada')
  if (linhas.length === 0) return []

  const minutosPor = new Map<string, number>()
  for (const grupo of em(linhas.map(c => c.id), 80)) {
    const horas = await todasAsLinhas<{ consultoria_id: string; duracao_calculada_minutos: number | null; duracao_manual_minutos: number | null; usa_duracao_manual: boolean }>((de, ate) =>
      supabase.from('agenda_time_entries').select('consultoria_id, duracao_calculada_minutos, duracao_manual_minutos, usa_duracao_manual').in('consultoria_id', grupo).range(de, ate))
    for (const h of horas) minutosPor.set(h.consultoria_id, (minutosPor.get(h.consultoria_id) ?? 0) + (calculateEffectiveMinutes(h) ?? 0))
  }
  const { data: perfis } = await supabase.from('profiles').select('id, nome')
  const nomePerfil = new Map((perfis ?? []).map(p => [p.id as string, p.nome as string]))

  return linhas
    .sort((a, b) => b.data_pedido.localeCompare(a.data_pedido))
    .map(c => ({
      titulo: c.titulo, situacao: SITUACAO_CONSULTORIA[c.status] ?? c.status, area: c.area, dataPedido: brData(c.data_pedido),
      responsavel: c.responsavel_id ? nomePerfil.get(c.responsavel_id) ?? null : null, minutos: minutosPor.get(c.id) ?? 0,
      descricao: c.descricao?.trim() || null,
    }))
}

const TIPOS_AGENDA: Record<string, string> = { audiencia: 'Audiência', prazo: 'Prazo', prazo_processual: 'Prazo', tarefa: 'Tarefa', evento: 'Evento', pericia: 'Perícia' }

/** Prazos, audiências e tarefas de cada processo: o que está em aberto e os últimos concluídos (Agenda + quadro, sem repetir nem trazer cancelado/arquivado). */
async function trabalhoDosProcessos(supabase: SupabaseClient, ids: string[]): Promise<Map<string, { emAberto: TrabalhoRel[]; concluidos: TrabalhoRel[] }>> {
  const agenda: { id: string; processo_id: string; tipo: string; titulo: string; status: string; data_inicio: string | null; prazo_final: string | null; responsavel: string | null }[] = []
  const cartoes: { processo_id: string; titulo: string; status: string; prazo: string | null; responsavel: string | null; arquivado: boolean | null; agenda_item_id: string | null }[] = []
  for (const grupo of em(ids, 80)) {
    agenda.push(...await todasAsLinhas((de, ate) => supabase.from('agenda_items').select('id, processo_id, tipo, titulo, status, data_inicio, prazo_final, responsavel').in('processo_id', grupo).range(de, ate)))
    cartoes.push(...await todasAsLinhas((de, ate) => supabase.from('kanban_tasks').select('processo_id, titulo, status, prazo, responsavel, arquivado, agenda_item_id').in('processo_id', grupo).range(de, ate)))
  }
  const idsDaAgenda = new Set(agenda.map(a => a.id))
  const dados: { processo_id: string; concluido: boolean; item: TrabalhoRel }[] = []
  for (const a of agenda) {
    if (a.status === 'cancelado') continue
    const iso = (a.prazo_final ?? a.data_inicio)?.slice(0, 10) ?? null
    dados.push({ processo_id: a.processo_id, concluido: a.status === 'concluido', item: { tipo: TIPOS_AGENDA[a.tipo] ?? 'Tarefa', titulo: a.titulo, data: iso ? brData(iso) : null, dataIso: iso, responsavel: a.responsavel } })
  }
  for (const c of cartoes) {
    if (c.arquivado || (c.agenda_item_id && idsDaAgenda.has(c.agenda_item_id))) continue
    const iso = c.prazo?.slice(0, 10) ?? null
    dados.push({ processo_id: c.processo_id, concluido: c.status === 'concluido', item: { tipo: 'Tarefa', titulo: c.titulo, data: iso ? brData(iso) : null, dataIso: iso, responsavel: c.responsavel } })
  }
  const porData = (dir: 1 | -1) => (a: TrabalhoRel, b: TrabalhoRel) =>
    a.dataIso && b.dataIso ? dir * a.dataIso.localeCompare(b.dataIso) : a.dataIso ? -1 : b.dataIso ? 1 : 0
  const mapa = new Map<string, { emAberto: TrabalhoRel[]; concluidos: TrabalhoRel[] }>()
  for (const d of dados) {
    const lista = mapa.get(d.processo_id) ?? { emAberto: [], concluidos: [] }
    ;(d.concluido ? lista.concluidos : lista.emAberto).push(d.item)
    mapa.set(d.processo_id, lista)
  }
  for (const l of mapa.values()) { l.emAberto.sort(porData(1)); l.concluidos.sort(porData(-1)); l.concluidos = l.concluidos.slice(0, 5) }
  return mapa
}

/** Processo arquivado, baixado (encerrado) ou substabelecido não entra no relatório: ele só traz o que está em andamento (ativo ou suspenso). */
const STATUS_FORA_DO_RELATORIO: readonly string[] = STATUS_FORA_DO_ACOMPANHAMENTO

/** Dados do processo, partes e andamentos de cada processo (comum aos relatórios por pessoa e por empresa). */
async function montarProcessosRel(supabase: SupabaseClient, ids: string[], qualificacaoPorProcesso: Map<string, string | null>): Promise<ProcessoRel[]> {
  if (ids.length === 0) return []

  const campos = 'id, numero_processo, titulo, area_direito, status, fase, tribunal, vara, comarca, classe_processual, valor_causa, data_distribuicao, observacoes, advogado_caso_id, cliente:clientes(nome)'
  const processos: Record<string, unknown>[] = []
  const partes: { processo_id: string; pessoa_nome: string; tipo_parte: string; observacoes: string | null }[] = []
  const andamentos: { processo_id: string; data_andamento: string; tipo: string; titulo: string; descricao: string | null }[] = []
  for (const grupo of em(ids, 80)) {
    processos.push(...await todasAsLinhas<Record<string, unknown>>((de, ate) => supabase.from('processos').select(campos).in('id', grupo).range(de, ate)))
    partes.push(...await todasAsLinhas((de, ate) => supabase.from('partes_processo').select('processo_id, pessoa_nome, tipo_parte, observacoes').in('processo_id', grupo).range(de, ate)))
    andamentos.push(...await todasAsLinhas((de, ate) => supabase.from('processo_andamentos').select('processo_id, data_andamento, tipo, titulo, descricao').in('processo_id', grupo).order('data_andamento', { ascending: false }).range(de, ate)))
  }
  const { data: perfis } = await supabase.from('profiles').select('id, nome')
  const nomePerfil = new Map((perfis ?? []).map(p => [p.id as string, p.nome as string]))

  const trabalhoPor = await trabalhoDosProcessos(supabase, ids)
  const partesPor = new Map<string, ParteRel[]>()
  for (const p of partes) {
    const lista = partesPor.get(p.processo_id) ?? []
    lista.push({ nome: p.pessoa_nome, tipo: TIPOS_PARTE[p.tipo_parte] ?? p.tipo_parte, qualificacao: p.tipo_parte === 'outro' ? qualificacaoDoVinculo(p.observacoes) : null })
    partesPor.set(p.processo_id, lista)
  }
  const andamentosPor = new Map<string, AndamentoRel[]>()
  for (const a of andamentos) {
    const lista = andamentosPor.get(a.processo_id) ?? []
    lista.push({ data: brData(a.data_andamento), tipo: TIPOS_ANDAMENTO[a.tipo] ?? 'Andamento', descricao: (a.descricao?.trim() || a.titulo || '').trim() })
    andamentosPor.set(a.processo_id, lista)
  }

  const saida: ProcessoRel[] = processos.filter(p => !STATUS_FORA_DO_RELATORIO.includes(p.status as string)).map(p => {
    const id = p.id as string
    const todas = partesPor.get(id) ?? []
    const contrarios = todas.filter(x => x.tipo === 'Réu' || x.tipo === 'Autor' || x.tipo === 'Terceiro').map(x => x.nome)
    const ands = andamentosPor.get(id) ?? []
    const fallback = ands.length === 0 ? ultimoAndamentoDasObservacoes(p.observacoes as string | null) : null
    const cli = p.cliente as { nome?: string } | { nome?: string }[] | null
    return {
      id,
      numero: (p.numero_processo as string | null)?.replace(/^"|"$/g, '') ?? 'sem número',
      titulo: p.titulo as string,
      area: p.area_direito as string,
      status: p.status as string,
      fase: (p.fase as string | null) ?? null,
      tribunal: (p.tribunal as string | null) ?? null,
      vara: (p.vara as string | null) ?? null,
      comarca: (p.comarca as string | null) ?? null,
      classe: (p.classe_processual as string | null) ?? null,
      valorCausa: p.valor_causa == null ? null : Number(p.valor_causa),
      distribuicao: brData(p.data_distribuicao as string | null) || null,
      advogado: p.advogado_caso_id ? nomePerfil.get(p.advogado_caso_id as string) ?? null : null,
      cliente: (Array.isArray(cli) ? cli[0]?.nome : cli?.nome) ?? null,
      qualificacaoDaPessoa: qualificacaoPorProcesso.get(id) ?? null,
      contrario: contrarios.length ? contrarios.join('; ') : null,
      partes: todas,
      andamentos: fallback ? [fallback] : ands,
      trabalho: trabalhoPor.get(id) ?? { emAberto: [], concluidos: [] },
    }
  })
  saida.sort((a, b) => (a.status === 'ativo' ? 0 : 1) - (b.status === 'ativo' ? 0 : 1) || a.numero.localeCompare(b.numero, 'pt-BR', { numeric: true }))
  return saida
}
