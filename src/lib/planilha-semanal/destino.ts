// Onde os registros da PLANILHA SEMANAL são gravados e de onde vem o histórico da PLANILHA DIÁRIA: o Kanban do PEDV
// (kanban_tasks, origem 'automacao'). A única conversa com o Trello é de LEITURA, enquanto a coleta diária passar por
// lá: cartão criado e arquivado antes da sincronização nunca chega ao Kanban.

import { createHash } from 'node:crypto'
import { digitosCnj, formatarCnj } from '@/lib/ingest/planilha-diaria'
import { calculateSimpleSLA } from '@/lib/kanban-sla'
import { fetchClosedCards, fetchLists } from '@/lib/trello/api'
import type { PassagemDiaria } from './cartao'
import { lerCartaoDiaria, type CartaoBruto } from './historico'
import { erroSeguro } from './util'

type Db = { from: (t: string) => any }  // eslint-disable-line @typescript-eslint/no-explicit-any

export interface Destino {
  nome: 'pedv'
  /** cartões da diária destes processos; `desde` = data da publicação mais antiga em análise */
  historico(cnjs: string[], desde: string): Promise<{ porCnj: Map<string, PassagemDiaria[]>; avisos: string[]; completo: boolean }>
  /** descrições de tudo o que já existe na PLANILHA SEMANAL (inclusive arquivado), para não duplicar */
  existentes(): Promise<Array<{ descricao: string; referencia: string }>>
  criar(r: { titulo: string; marcador: string; comentario: string }): Promise<{ referencia: string }>
}

export interface CartaoArquivado { id: string; name: string; desc: string; lista: string }
export type LerArquivados = (desde: string) => Promise<CartaoArquivado[]>

/** O id de um cartão do Trello começa com o instante em que ele nasceu (segundos, em hexadecimal). */
const nascimentoTrello = (id: string | null): string | null => {
  const segundos = /^[0-9a-f]{24}$/i.test(id ?? '') ? parseInt(id!.slice(0, 8), 16) : 0
  return segundos ? new Date(segundos * 1000).toISOString() : null
}

/** Arquivados do quadro do Trello (só leitura). Sem integração ativa, o Kanban é a única fonte. */
const arquivadosDoTrello = (db: Db): LerArquivados => async desde => {
  const { data, error } = await db.from('trello_integrations').select('board_id, api_key, api_token')
    .eq('ativo', true).order('created_at', { ascending: false }).limit(1).maybeSingle()
  if (error) throw new Error(`integração não lida: ${error.message}`)
  if (!data) return []
  const [cartoes, listas] = await Promise.all([
    fetchClosedCards(data.board_id, desde, data.api_key, data.api_token),
    fetchLists(data.board_id, data.api_key, data.api_token),
  ])
  const nomes = new Map(listas.map(l => [l.id, l.name]))
  return cartoes.map(c => ({ id: c.id, name: c.name, desc: c.desc ?? '', lista: nomes.get(c.idList) ?? 'sem coluna' }))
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

export function destinoPedv(db: Db, semanal: { trello_list_id: string; trello_list_name: string; posicao: number | null }, lerArquivados: LerArquivados = arquivadosDoTrello(db)): Destino {
  return {
    nome: 'pedv',
    async historico(cnjs, desde) {
      const digitos = [...new Set(cnjs.map(c => digitosCnj(c)).filter(Boolean) as string[])]
      const porCnj = new Map<string, PassagemDiaria[]>()
      const avisos: string[] = []
      let completo = true
      if (!digitos.length) return { porCnj, avisos, completo }
      const falhou = (aviso: string) => { completo = false; avisos.push(aviso) }
      const procurados = new Set(digitos)
      const guardar = (bruto: CartaoBruto, colunaAtual: string, referencia: string) => {
        const c = lerCartaoDiaria(bruto)
        if (c && procurados.has(c.cnj)) porCnj.set(c.cnj, [...(porCnj.get(c.cnj) ?? []), { publicacao: c.publicacao, entrada: c.entrada, colunaAtual, referencia }])
      }

      // 1) Kanban. Em lotes, porque cada consulta devolve no máximo 1.000 linhas.
      const jaNoKanban = new Set<string>()
      for (let i = 0; i < digitos.length; i += 40) {
        const lote = digitos.slice(i, i + 40)
        const { data: cartoes, error } = await db.from('kanban_tasks')
          .select('id, titulo, descricao, trello_list_nome, arquivado, arquivado_em, created_at, origem, origem_id')
          .or(lote.map(d => `titulo.ilike.%${formatarCnj(d)}%`).join(','))
        if (error) falhou(`Cartões da diária não lidos: ${error.message}`)
        for (const t of (cartoes ?? []) as Array<{ id: string; titulo: string; descricao: string | null; trello_list_nome: string | null; arquivado: boolean; arquivado_em: string | null; created_at: string; origem: string; origem_id: string | null }>) {
          if (t.origem === 'trello' && t.origem_id) jaNoKanban.add(t.origem_id)
          // Cartão de sombra da coleta (arquivado sem data de arquivamento): nunca apareceu no quadro.
          if (t.origem === 'automacao' && t.arquivado && !t.arquivado_em) continue
          guardar(
            { titulo: t.titulo, descricao: t.descricao, coluna: t.trello_list_nome, arquivado: t.arquivado, criadoEm: (t.origem === 'trello' ? nascimentoTrello(t.origem_id) : null) ?? t.created_at, chaveIngest: t.origem === 'automacao' ? t.origem_id : null },
            `${t.trello_list_nome ?? 'sem coluna'}${t.arquivado ? ' (arquivado)' : ''}`,
            `cartão "${t.titulo.slice(0, 80)}" no Kanban do PEDV`,
          )
        }
      }

      // 2) Arquivados no Trello que o Kanban não tem. O id do cartão carrega a data de criação.
      try {
        for (const c of await lerArquivados(desde)) {
          if (jaNoKanban.has(c.id)) continue
          const criadoEm = nascimentoTrello(c.id) ?? `${desde}T12:00:00Z`
          guardar(
            { titulo: c.name, descricao: c.desc, coluna: c.lista, arquivado: true, criadoEm },
            `${c.lista} (arquivado no Trello)`,
            `cartão "${c.name.slice(0, 80)}" arquivado no Trello`,
          )
        }
      } catch (e) { falhou(`Arquivados do Trello não lidos: ${erroSeguro(e)}`) }
      return { porCnj, avisos, completo }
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
