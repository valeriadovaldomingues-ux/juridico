// Onde os registros da PLANILHA SEMANAL são gravados e de onde vem o histórico da PLANILHA DIÁRIA: o Kanban do PEDV
// (kanban_tasks, origem 'automacao'). Nada aqui fala com o Trello: a rotina nasce para dispensá-lo.
//
// Histórico da diária: o gatilho do banco (kanban_lista_historico) registra cada movimentação a partir da migração;
// antes disso só há aproximação pela data de criação do cartão (o CNJ é lido do título, pois o número do processo vem
// vazio nos cartões do Trello). A rotina só afirma "não passou pela diária" quando o registro cobre a semana inteira.

import { createHash } from 'node:crypto'
import { digitosCnj, formatarCnj } from '@/lib/ingest/planilha-diaria'
import { calculateSimpleSLA } from '@/lib/kanban-sla'
import type { PassagemDiaria } from './cartao'
import { diasNaDiaria, ehColunaDiaria, type EstadoCartao } from './historico'
import { extrairProcessos } from './util'

type Db = { from: (t: string) => any }  // eslint-disable-line @typescript-eslint/no-explicit-any

export interface Destino {
  nome: 'pedv'
  historico(cnjs: string[], semana: { inicio: string; fim: string }): Promise<{ porCnj: Map<string, PassagemDiaria[]>; avisos: string[]; inicioRegistro: string | null }>
  /** descrições de tudo o que já existe na PLANILHA SEMANAL (inclusive arquivado), para não duplicar */
  existentes(): Promise<Array<{ descricao: string; referencia: string }>>
  criar(r: { titulo: string; marcador: string; comentario: string }): Promise<{ referencia: string }>
}

const NOME_SEMANAL = 'PLANILHA SEMANAL'

async function listaPorNome(db: Db, nome: string) {
  const { data } = await db.from('trello_list_mappings').select('trello_list_id, trello_list_name, posicao').ilike('trello_list_name', nome).limit(1).maybeSingle()
  return data as { trello_list_id: string; trello_list_name: string; posicao: number | null } | null
}

export async function escolherDestino(db: Db): Promise<Destino | { erro: string }> {
  const semanal = await listaPorNome(db, NOME_SEMANAL)
  if (!semanal) return { erro: 'A coluna "PLANILHA SEMANAL" não está cadastrada no Kanban.' }
  return destinoPedv(db, semanal)
}

function destinoPedv(db: Db, semanal: { trello_list_id: string; trello_list_name: string; posicao: number | null }): Destino {
  return {
    nome: 'pedv',
    async historico(cnjs, semana) {
      const digitos = [...new Set(cnjs.map(c => digitosCnj(c)).filter(Boolean) as string[])]
      const porCnj = new Map<string, PassagemDiaria[]>()
      const avisos: string[] = []
      const { data: ini } = await db.from('kanban_lista_historico').select('em').eq('tipo', 'inicio').order('em', { ascending: true }).limit(1).maybeSingle()
      const inicioRegistro: string | null = ini?.em ?? null
      if (!digitos.length) return { porCnj, avisos, inicioRegistro }

      // 1) Exato: movimentações registradas pelo gatilho do banco.
      const { data: estados, error: e1 } = await db.from('kanban_lista_historico')
        .select('task_id, cnj_digitos, lista_nome, arquivado, em').eq('tipo', 'estado').in('cnj_digitos', digitos).order('em', { ascending: true })
      if (e1) avisos.push(`Histórico de movimentações não lido: ${e1.message}`)
      const porTarefa = new Map<string, { cnj: string; estados: EstadoCartao[] }>()
      for (const e of (estados ?? []) as Array<{ task_id: string; cnj_digitos: string } & EstadoCartao>) {
        const t = porTarefa.get(e.task_id) ?? { cnj: e.cnj_digitos, estados: [] }
        t.estados.push(e); porTarefa.set(e.task_id, t)
      }

      // 2) Aproximado: cartões das colunas da diária com o CNJ no título (o número do processo costuma vir vazio nos
      //    cartões do Trello). Vale a data de criação do cartão, se caiu na semana anterior.
      const filtros = digitos.map(d => `titulo.ilike.%${formatarCnj(d)}%`).join(',')
      const { data: cartoes, error: e2 } = await db.from('kanban_tasks')
        .select('id, titulo, trello_list_nome, arquivado, created_at').or(filtros)
      if (e2) avisos.push(`Cartões da diária não lidos: ${e2.message}`)
      for (const c of (cartoes ?? []) as Array<{ id: string; titulo: string; trello_list_nome: string | null; arquivado: boolean; created_at: string }>) {
        const cnj = extrairProcessos(c.titulo).map(x => digitosCnj(x)!).find(d => digitos.includes(d))
        if (!cnj) continue
        const coluna = `${c.trello_list_nome ?? 'sem coluna'}${c.arquivado ? ' (arquivado)' : ''}`
        const referencia = `cartão "${c.titulo.slice(0, 80)}" no Kanban do PEDV`
        const exato = porTarefa.get(c.id)
        let dias: string[]
        let aproximada = false
        if (exato) dias = diasNaDiaria(exato.estados, semana)
        else {
          const criado = new Date(c.created_at).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' })
          dias = ehColunaDiaria(c.trello_list_nome) || c.arquivado ? (criado >= semana.inicio && criado <= semana.fim ? [criado] : []) : []
          aproximada = true
        }
        if (dias.length) porCnj.set(cnj, [...(porCnj.get(cnj) ?? []), { dias, colunaAtual: coluna, referencia, fonte: 'pedv', aproximada }])
      }
      return { porCnj, avisos, inicioRegistro }
    },
    async existentes() {
      const { data } = await db.from('kanban_tasks').select('id, descricao').eq('trello_list_id', semanal.trello_list_id).ilike('descricao', '%AUTOMACAO_%')
      return ((data ?? []) as Array<{ id: string; descricao: string }>).map(t => ({ descricao: t.descricao ?? '', referencia: t.id }))
    },
    async criar(r) {
      const { data: maxRow } = await db.from('kanban_tasks').select('ordem').eq('status', 'a_fazer').order('ordem', { ascending: false }).limit(1).maybeSingle()
      const sla = calculateSimpleSLA({ tipo: 'tarefa', origem: 'automacao', data: null, status: 'a_fazer', prioridade: 'media' } as Parameters<typeof calculateSimpleSLA>[0])
      const origemId = `semanal:${createHash('sha1').update(r.marcador).digest('hex')}`
      const { data, error } = await db.from('kanban_tasks').insert({
        titulo: r.titulo.slice(0, 500), descricao: `${r.marcador}\n\n${r.comentario}`.slice(0, 20000), status: 'a_fazer', tipo: 'tarefa', prioridade: 'media',
        trello_list_id: semanal.trello_list_id, trello_list_nome: semanal.trello_list_name, trello_list_pos: semanal.posicao ?? null,
        origem: 'automacao', origem_id: origemId, ordem: maxRow ? maxRow.ordem + 1 : 0, sla_level: sla.sla_level, sla_due_at: sla.sla_due_at, arquivado: false,
      }).select('id').single()
      if (error) throw new Error(error.code === '23505' ? 'registro já existe (duplicado barrado pelo banco)' : `não foi possível gravar no Kanban: ${error.message}`)
      return { referencia: data.id as string }
    },
  }
}
