// Etiquetas de cor dos cartões do Kanban. Gravação só pelo servidor (service role); a RLS deixa a equipe ativa apenas ler.
// A etiqueta é de todos (como no Trello): qualquer pessoa da equipe cria e coloca nos cartões; editar ou apagar a etiqueta
// em si é de quem a criou, de sócio e de gerente (ver podeMexerNaEtiqueta).

import type { Db, Falha, Quem } from './conversa'
import { ehCorDeEtiqueta, limparNomeDaEtiqueta, podeMexerNaEtiqueta, type Etiqueta } from './etiquetas'

export const MAX_ETIQUETAS_POR_CARTAO = 20
export const MAX_ETIQUETAS = 200

export type EtiquetaCompleta = Etiqueta & { criado_por: string | null }

const COLUNAS = 'id, nome, cor, criado_por'
const ehUuid = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)
const falha = (erro: string, status: number): Falha => ({ ok: false, erro, status })
const checar = (error: { message: string } | null | undefined) => { if (error) throw new Error(error.message) }
const igual = (a: string, b: string) => a.localeCompare(b, 'pt-BR', { sensitivity: 'base' }) === 0

export async function listarEtiquetas(db: Db): Promise<EtiquetaCompleta[]> {
  const { data, error } = await db.from('kanban_etiquetas').select(COLUNAS).order('criado_em', { ascending: true })
  checar(error)
  return (data ?? []) as EtiquetaCompleta[]
}

export async function criarEtiqueta(db: Db, quem: Quem, entrada: { nome?: unknown; cor?: unknown }): Promise<{ ok: true; etiqueta: EtiquetaCompleta } | Falha> {
  if (!ehCorDeEtiqueta(entrada.cor)) return falha('Escolha uma das cores da lista.', 400)
  const nome = limparNomeDaEtiqueta(entrada.nome)

  const { data: mesmaCor, error: e1 } = await db.from('kanban_etiquetas').select('id, nome').eq('cor', entrada.cor)
  checar(e1)
  if ((mesmaCor ?? []).some((e: { nome: string }) => igual(e.nome, nome))) return falha('Já existe uma etiqueta com esse nome e essa cor.', 409)
  const { count, error: e2 } = await db.from('kanban_etiquetas').select('id', { count: 'exact', head: true })
  checar(e2)
  if ((count ?? 0) >= MAX_ETIQUETAS) return falha('Há etiquetas demais. Apague as que não usa mais.', 400)

  const { data, error } = await db.from('kanban_etiquetas').insert({ nome, cor: entrada.cor, criado_por: quem.id }).select(COLUNAS).single()
  checar(error)
  return { ok: true, etiqueta: data as EtiquetaCompleta }
}

async function acharEtiqueta(db: Db, id: string): Promise<EtiquetaCompleta | null> {
  if (!ehUuid(id)) return null
  const { data, error } = await db.from('kanban_etiquetas').select(COLUNAS).eq('id', id).maybeSingle()
  checar(error)
  return (data as EtiquetaCompleta | null) ?? null
}

export async function editarEtiqueta(db: Db, quem: Quem, id: string, entrada: { nome?: unknown; cor?: unknown }): Promise<{ ok: true; etiqueta: EtiquetaCompleta } | Falha> {
  const atual = await acharEtiqueta(db, id)
  if (!atual) return falha('Etiqueta não encontrada.', 404)
  if (!podeMexerNaEtiqueta(atual, quem)) return falha('Só quem criou a etiqueta, sócio ou gerente pode mudá-la.', 403)

  const mudancas: { nome?: string; cor?: string } = {}
  if (entrada.cor !== undefined) {
    if (!ehCorDeEtiqueta(entrada.cor)) return falha('Escolha uma das cores da lista.', 400)
    mudancas.cor = entrada.cor
  }
  if (entrada.nome !== undefined) mudancas.nome = limparNomeDaEtiqueta(entrada.nome)
  if (Object.keys(mudancas).length === 0) return { ok: true, etiqueta: atual }

  const { data, error } = await db.from('kanban_etiquetas').update(mudancas).eq('id', id).select(COLUNAS).single()
  checar(error)
  return { ok: true, etiqueta: data as EtiquetaCompleta }
}

export async function apagarEtiqueta(db: Db, quem: Quem, id: string): Promise<{ ok: true } | Falha> {
  const atual = await acharEtiqueta(db, id)
  if (!atual) return falha('Etiqueta não encontrada.', 404)
  if (!podeMexerNaEtiqueta(atual, quem)) return falha('Só quem criou a etiqueta, sócio ou gerente pode apagá-la.', 403)
  // Sai de todos os cartões (o banco também faz isso em cascata); os cartões em si ficam.
  const { error: e1 } = await db.from('kanban_cartao_etiquetas').delete().eq('etiqueta_id', id)
  checar(e1)
  const { error: e2 } = await db.from('kanban_etiquetas').delete().eq('id', id)
  checar(e2)
  return { ok: true }
}

/** Troca o conjunto de etiquetas de UM cartão pelo informado; só mexe nesse cartão. */
export async function definirEtiquetasDoCartao(db: Db, taskId: string, ids: unknown): Promise<{ ok: true; etiquetas: EtiquetaCompleta[] } | Falha> {
  if (!Array.isArray(ids) || !ids.every(ehUuid)) return falha('Lista de etiquetas inválida.', 400)
  const desejadas = [...new Set(ids as string[])]
  if (desejadas.length > MAX_ETIQUETAS_POR_CARTAO) return falha(`Um cartão aceita até ${MAX_ETIQUETAS_POR_CARTAO} etiquetas.`, 400)

  if (!ehUuid(taskId)) return falha('Cartão não encontrado.', 404)
  const { data: cartao, error: e0 } = await db.from('kanban_tasks').select('id').eq('id', taskId).maybeSingle()
  checar(e0)
  if (!cartao) return falha('Cartão não encontrado.', 404)

  let existentes: EtiquetaCompleta[] = []
  if (desejadas.length > 0) {
    const { data, error } = await db.from('kanban_etiquetas').select(COLUNAS).in('id', desejadas).order('criado_em', { ascending: true })
    checar(error)
    existentes = (data ?? []) as EtiquetaCompleta[]
    if (existentes.length !== desejadas.length) return falha('Alguma etiqueta não existe mais. Atualize a tela e tente de novo.', 400)
  }

  const { data: ligadas, error: e1 } = await db.from('kanban_cartao_etiquetas').select('etiqueta_id').eq('task_id', taskId)
  checar(e1)
  const atuais = new Set<string>((ligadas ?? []).map((l: { etiqueta_id: string }) => l.etiqueta_id))
  const sair = [...atuais].filter(id => !desejadas.includes(id))
  const entrar = desejadas.filter(id => !atuais.has(id))

  if (sair.length > 0) {
    const { error } = await db.from('kanban_cartao_etiquetas').delete().eq('task_id', taskId).in('etiqueta_id', sair)
    checar(error)
  }
  if (entrar.length > 0) {
    const { error } = await db.from('kanban_cartao_etiquetas').insert(entrar.map(etiqueta_id => ({ task_id: taskId, etiqueta_id })))
    checar(error)
  }
  return { ok: true, etiquetas: existentes }
}
