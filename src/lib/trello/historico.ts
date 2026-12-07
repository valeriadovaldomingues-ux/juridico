// Traz para o Kanban o que só existe no Trello: comentários, anexos e checklists. Pode rodar quantas vezes quiser
// (a chave é o id do Trello). Os anexos entram primeiro como link; os arquivos são copiados depois, em lotes.

import { nomeSeguro } from '@/lib/portal-cliente/envios'
import { MAX_BYTES, MAX_TEXTO } from '@/lib/kanban/conversa-tipos'
import type { Db } from '@/lib/kanban/conversa'

export interface ComentarioTrello { id: string; cardId: string; texto: string; data: string; membroId: string | null; membroNome: string }
export interface AnexoTrello { id: string; cardId: string; nome: string; url: string; tamanho: number | null; tipo: string | null; data: string; membroId: string | null; enviado: boolean }
export interface ChecklistTrello { id: string; cardId: string; nome: string; itens: { nome: string; feito: boolean }[] }

export interface FonteTrello {
  comentarios(desde?: string): Promise<ComentarioTrello[]>
  anexos(desde?: string): Promise<AnexoTrello[]>
  checklists(): Promise<ChecklistTrello[]>
  baixar(url: string): Promise<ArrayBuffer>
}

export interface ResumoImportacao { comentarios: number; anexos: number; checklists: number; semCartao: number }

const checar = (error: { message: string } | null | undefined) => { if (error) throw new Error(error.message) }

async function todas<T>(consulta: (de: number, ate: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const saida: T[] = []
  for (let de = 0; ; de += 1000) {
    const { data, error } = await consulta(de, de + 999)
    checar(error)
    saida.push(...(data ?? []))
    if ((data ?? []).length < 1000) return saida
  }
}

async function gravarEmLotes(db: Db, tabela: string, linhas: Record<string, unknown>[], ignorarRepetido: boolean) {
  for (let i = 0; i < linhas.length; i += 500) {
    const { error } = await db.from(tabela).upsert(linhas.slice(i, i + 500), { onConflict: 'origem_id', ignoreDuplicates: ignorarRepetido })
    checar(error)
  }
}

/** `desde` = só o recente (sem checklists), usado junto da sincronização enquanto o Trello ainda estiver ligado. */
export async function importarHistorico(db: Db, fonte: FonteTrello, opcoes: { desde?: string } = {}): Promise<ResumoImportacao> {
  const [listaComentarios, listaAnexos, listaChecklists] = await Promise.all([
    fonte.comentarios(opcoes.desde), fonte.anexos(opcoes.desde), opcoes.desde ? Promise.resolve([]) : fonte.checklists(),
  ])
  // Só procura no PEDV os cartões citados (no uso diário são poucos).
  const citados = [...new Set([...listaComentarios, ...listaAnexos, ...listaChecklists].map(x => x.cardId).filter(Boolean))]
  const tarefa = new Map<string, string>()
  for (let i = 0; i < citados.length; i += 200) {
    const r = await db.from('kanban_tasks').select('id, origem_id').eq('origem', 'trello').in('origem_id', citados.slice(i, i + 200))
    checar(r.error)
    for (const c of (r.data ?? []) as { id: string; origem_id: string }[]) tarefa.set(c.origem_id, c.id)
  }
  const { data: membros, error } = await db.from('trello_member_mappings').select('trello_member_id, profile_id')
  checar(error)
  const perfil = new Map(((membros ?? []) as { trello_member_id: string; profile_id: string | null }[]).map(m => [m.trello_member_id, m.profile_id]))
  const nomes = new Map<string, string>()
  const resumo: ResumoImportacao = { comentarios: 0, anexos: 0, checklists: 0, semCartao: 0 }

  const comentarios: Record<string, unknown>[] = []
  for (const c of listaComentarios) {
    if (c.membroId) nomes.set(c.membroId, c.membroNome)
    const taskId = tarefa.get(c.cardId)
    if (!taskId) { resumo.semCartao++; continue }
    if (!c.texto.trim()) continue
    comentarios.push({ task_id: taskId, autor_id: perfil.get(c.membroId ?? '') ?? null, autor_nome: c.membroNome, texto: c.texto.slice(0, MAX_TEXTO), origem: 'trello', origem_id: c.id, criado_em: c.data })
  }
  resumo.comentarios = comentarios.length
  await gravarEmLotes(db, 'kanban_comentarios', comentarios, false) // texto editado no Trello é atualizado

  const anexos: Record<string, unknown>[] = []
  for (const a of listaAnexos) {
    const taskId = tarefa.get(a.cardId)
    if (!taskId) continue
    anexos.push({ task_id: taskId, autor_id: perfil.get(a.membroId ?? '') ?? null, autor_nome: nomes.get(a.membroId ?? '') ?? 'Trello', nome: a.nome.slice(0, 255) || 'anexo', url: a.url, tamanho: a.tamanho, tipo_mime: a.tipo, copiar: a.enviado, origem: 'trello', origem_id: a.id, pronto: true, criado_em: a.data })
  }
  resumo.anexos = anexos.length
  await gravarEmLotes(db, 'kanban_anexos', anexos, true) // nunca sobrescreve: o arquivo pode já ter sido copiado

  if (!opcoes.desde) {
    const listas: Record<string, unknown>[] = []
    for (const l of listaChecklists) {
      const taskId = tarefa.get(l.cardId)
      if (!taskId || !l.itens.length) continue
      const texto = [`**Checklist: ${l.nome}**`, ...l.itens.map(i => `${i.feito ? '☑' : '☐'} ${i.nome}`)].join('\n')
      listas.push({ task_id: taskId, autor_id: null, autor_nome: 'Checklist do Trello', texto: texto.slice(0, MAX_TEXTO), origem: 'trello', origem_id: `checklist:${l.id}` })
    }
    resumo.checklists = listas.length
    await gravarEmLotes(db, 'kanban_comentarios', listas, false)
  }
  return resumo
}

type StorageDeCopia = { upload: (caminho: string, corpo: ArrayBuffer, opcoes?: { contentType?: string; upsert?: boolean }) => PromiseLike<{ error: { message: string } | null }> }

/** Copia os arquivos que ainda estão só no Trello. Para ao fim do tempo dado e informa quantos faltam. */
export async function copiarArquivos(db: Db, storage: StorageDeCopia, fonte: FonteTrello, opcoes: { prazoMs?: number } = {}): Promise<{ copiados: number; falhas: number; restantes: number }> {
  const fim = Date.now() + (opcoes.prazoMs ?? 40_000)
  const pendentes = await todas<{ id: string; task_id: string; nome: string; url: string; tamanho: number | null; tipo_mime: string | null; caminho?: string | null; falha?: string | null }>((de, ate) =>
    db.from('kanban_anexos').select('id, task_id, nome, url, tamanho, tipo_mime, caminho, falha').eq('origem', 'trello').eq('copiar', true).is('caminho', null).is('falha', null).order('id').range(de, ate))
  let copiados = 0
  let falhas = 0
  for (const a of pendentes) {
    if (Date.now() > fim) break
    try {
      if ((a.tamanho ?? 0) > MAX_BYTES) throw new Error('maior que 50 MB: continua como link do Trello')
      const corpo = await fonte.baixar(a.url)
      if (corpo.byteLength > MAX_BYTES) throw new Error('maior que 50 MB: continua como link do Trello')
      const caminho = `${a.task_id}/${a.id}-${nomeSeguro(a.nome)}`
      const { error } = await storage.upload(caminho, corpo, { contentType: a.tipo_mime || 'application/octet-stream', upsert: true })
      checar(error)
      checar((await db.from('kanban_anexos').update({ caminho, tamanho: corpo.byteLength }).eq('id', a.id)).error)
      copiados++
    } catch (e) {
      checar((await db.from('kanban_anexos').update({ falha: (e instanceof Error ? e.message : String(e)).slice(0, 300) }).eq('id', a.id)).error)
      falhas++
    }
  }
  return { copiados, falhas, restantes: pendentes.length - copiados - falhas }
}
