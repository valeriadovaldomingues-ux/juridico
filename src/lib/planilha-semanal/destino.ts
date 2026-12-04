// Onde os registros da PLANILHA SEMANAL são gravados e de onde vem o histórico da PLANILHA DIÁRIA: o Kanban do PEDV
// (kanban_tasks, origem 'automacao'). Nada aqui fala com o Trello: a rotina nasce para dispensá-lo.
//
// Limite conhecido do histórico: o PEDV ainda não guarda o dia de CADA movimentação entre colunas. Por enquanto, "passou
// na diária" é inferido dos cartões do sistema com o número do processo que estão (ou entraram) nas colunas da diária na
// semana anterior; a data é aproximada e o comentário diz isso. É informativo: o registro semanal sai de qualquer forma.

import { createHash } from 'node:crypto'
import { digitosCnj, formatarCnj } from '@/lib/ingest/planilha-diaria'
import { calculateSimpleSLA } from '@/lib/kanban-sla'
import type { PassagemDiaria } from './cartao'

type Db = { from: (t: string) => any }  // eslint-disable-line @typescript-eslint/no-explicit-any

export interface Destino {
  nome: 'pedv'
  historico(cnjs: string[], semana: { inicio: string; fim: string }): Promise<{ porCnj: Map<string, PassagemDiaria[]>; avisos: string[] }>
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
      const formatados = cnjs.map(c => digitosCnj(c)).filter(Boolean).map(d => formatarCnj(d!))
      const porCnj = new Map<string, PassagemDiaria[]>()
      if (!formatados.length) return { porCnj, avisos: [] }
      const { data, error } = await db.from('kanban_tasks')
        .select('titulo, numero_processo, trello_list_nome, created_at')
        .in('numero_processo', formatados)
        .or('trello_list_nome.ilike.PLANILHA DI%,trello_list_nome.ilike.Pesquisa automática DJEN%')
        .gte('created_at', `${semana.inicio}T00:00:00-03:00`).lte('created_at', `${semana.fim}T23:59:59-03:00`)
      if (error) return { porCnj, avisos: [`Histórico do sistema não lido: ${error.message}`] }
      for (const t of (data ?? []) as Array<{ titulo: string; numero_processo: string; trello_list_nome: string; created_at: string }>) {
        const d = digitosCnj(t.numero_processo)!
        const dia = new Date(t.created_at).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' })
        porCnj.set(d, [...(porCnj.get(d) ?? []), { dias: [dia], colunaAtual: t.trello_list_nome, referencia: `cartão "${t.titulo.slice(0, 80)}" no Kanban do PEDV (data de entrada aproximada)`, fonte: 'pedv' }])
      }
      return { porCnj, avisos: [] }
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
