// Comentários e anexos dos cartões do Kanban. Gravação só pelo servidor (service role); a RLS deixa a equipe ativa apenas ler.
// O arquivo vai do navegador direto para o Storage por URL assinada (uma função da Vercel só recebe ~4,5 MB), e o anexo só
// aparece depois que o servidor confere que o arquivo chegou.

import { randomUUID } from 'node:crypto'
import { nomeSeguro } from '@/lib/portal-cliente/envios'
import { MAX_BYTES, MAX_TEXTO } from './conversa-tipos'
import type { Anexo, Comentario } from './conversa-tipos'

export { MAX_BYTES, MAX_TEXTO } from './conversa-tipos'
export const BUCKET_ANEXOS = 'kanban-anexos'

/* eslint-disable @typescript-eslint/no-explicit-any -- cliente mínimo (real ou falso) */
export type Db = { from: (tabela: string) => any }
export type Storage = {
  createSignedUploadUrl: (caminho: string) => PromiseLike<any>
  createSignedUrl: (caminho: string, segundos: number, opcoes?: { download?: string }) => PromiseLike<any>
  list: (pasta: string, opcoes?: { search?: string; limit?: number }) => PromiseLike<any>
  remove: (caminhos: string[]) => PromiseLike<any>
}
/* eslint-enable @typescript-eslint/no-explicit-any */

export type Quem = { id: string; nome: string; role: string }
export type Falha = { ok: false; erro: string; status: number }

const falha = (erro: string, status: number): Falha => ({ ok: false, erro, status })
const checar = (error: { message: string } | null | undefined) => { if (error) throw new Error(error.message) }

async function cartaoExiste(db: Db, taskId: string): Promise<boolean> {
  const { data, error } = await db.from('kanban_tasks').select('id').eq('id', taskId).maybeSingle()
  checar(error)
  return !!data
}

export async function listarConversa(db: Db, taskId: string): Promise<{ comentarios: Comentario[]; anexos: Anexo[] }> {
  const [c, a] = await Promise.all([
    db.from('kanban_comentarios').select('id, autor_id, autor_nome, texto, origem, criado_em').eq('task_id', taskId).order('criado_em', { ascending: false }),
    db.from('kanban_anexos').select('id, autor_id, autor_nome, nome, caminho, tamanho, origem, criado_em').eq('task_id', taskId).eq('pronto', true).order('criado_em', { ascending: false }),
  ])
  checar(c.error); checar(a.error)
  const anexos = ((a.data ?? []) as Array<Record<string, unknown>>).map(x => ({
    id: x.id, autor_id: x.autor_id ?? null, autor_nome: x.autor_nome, nome: x.nome, tamanho: x.tamanho ?? null,
    origem: x.origem, criado_em: x.criado_em, temArquivo: !!x.caminho,
  })) as Anexo[]
  return { comentarios: (c.data ?? []) as Comentario[], anexos }
}

export async function comentar(db: Db, quem: Quem, taskId: string, texto: unknown): Promise<{ ok: true; comentario: Comentario } | Falha> {
  const limpo = typeof texto === 'string' ? texto.trim() : ''
  if (!limpo) return falha('Escreva o comentário.', 400)
  if (limpo.length > MAX_TEXTO) return falha('Comentário longo demais.', 413)
  if (!(await cartaoExiste(db, taskId))) return falha('Cartão não encontrado.', 404)
  const { data, error } = await db.from('kanban_comentarios')
    .insert({ task_id: taskId, autor_id: quem.id, autor_nome: quem.nome, texto: limpo, origem: 'pedv' })
    .select('id, autor_id, autor_nome, texto, origem, criado_em').single()
  checar(error)
  return { ok: true, comentario: data as Comentario }
}

/** Acha um item do cartão e confere se `quem` pode apagá-lo. */
async function paraApagar(db: Db, tabela: 'kanban_comentarios' | 'kanban_anexos', quem: Quem, taskId: string, id: string) {
  const { data, error } = await db.from(tabela).select('*').eq('id', id).eq('task_id', taskId).maybeSingle()
  checar(error)
  if (!data) return falha('Não encontrado.', 404)
  if (data.origem === 'trello') return falha('Veio do Trello: não dá para apagar por aqui enquanto os dois estiverem ligados.', 409)
  if (data.autor_id !== quem.id && quem.role !== 'socio') return falha('Só quem enviou (ou um sócio) pode apagar.', 403)
  return { ok: true as const, linha: data as Record<string, unknown> }
}

export async function apagarComentario(db: Db, quem: Quem, taskId: string, id: string): Promise<{ ok: true } | Falha> {
  const r = await paraApagar(db, 'kanban_comentarios', quem, taskId, id)
  if (!r.ok) return r
  const { error } = await db.from('kanban_comentarios').delete().eq('id', id)
  checar(error)
  return { ok: true }
}

export async function solicitarAnexo(
  db: Db, storage: Storage, quem: Quem, taskId: string, entrada: { nome?: unknown; tamanho?: unknown; tipo?: unknown },
): Promise<{ ok: true; anexoId: string; caminho: string; token: string } | Falha> {
  const nome = typeof entrada.nome === 'string' ? entrada.nome.trim().slice(0, 255) : ''
  const tamanho = entrada.tamanho
  if (!nome) return falha('Arquivo inválido.', 400)
  if (typeof tamanho !== 'number' || !Number.isFinite(tamanho) || tamanho <= 0) return falha('Arquivo vazio.', 400)
  if (tamanho > MAX_BYTES) return falha('O arquivo passa de 50 MB.', 413)
  if (!(await cartaoExiste(db, taskId))) return falha('Cartão não encontrado.', 404)

  const caminho = `${taskId}/${randomUUID()}-${nomeSeguro(nome)}`
  const assinado = await storage.createSignedUploadUrl(caminho)
  checar(assinado.error)
  const { data, error } = await db.from('kanban_anexos').insert({
    task_id: taskId, nome, caminho, tamanho, tipo_mime: typeof entrada.tipo === 'string' ? entrada.tipo.slice(0, 150) : null,
    autor_id: quem.id, autor_nome: quem.nome, origem: 'pedv', pronto: false,
  }).select('id').single()
  checar(error)
  return { ok: true, anexoId: data.id as string, caminho, token: assinado.data.token as string }
}

export async function confirmarAnexo(db: Db, storage: Storage, quem: Quem, taskId: string, anexoId: string): Promise<{ ok: true } | Falha> {
  const { data, error } = await db.from('kanban_anexos').select('id, caminho, autor_id').eq('id', anexoId).eq('task_id', taskId).maybeSingle()
  checar(error)
  if (!data || data.autor_id !== quem.id) return falha('Anexo não encontrado.', 404)
  const caminho = data.caminho as string
  const corte = caminho.lastIndexOf('/')
  const lista = await storage.list(caminho.slice(0, corte), { search: caminho.slice(corte + 1), limit: 5 })
  checar(lista.error)
  const achado = (lista.data ?? []).find((i: { name: string }) => i.name === caminho.slice(corte + 1))
  const tamanho = Number(achado?.metadata?.size ?? 0)
  if (!(tamanho > 0)) return falha('O arquivo não chegou. Tente enviar de novo.', 409)
  const up = await db.from('kanban_anexos').update({ pronto: true, tamanho }).eq('id', anexoId)
  checar(up.error)
  return { ok: true }
}

export async function linkDoAnexo(db: Db, storage: Storage, taskId: string, anexoId: string): Promise<{ ok: true; url: string } | Falha> {
  const { data, error } = await db.from('kanban_anexos').select('nome, caminho, url').eq('id', anexoId).eq('task_id', taskId).eq('pronto', true).maybeSingle()
  checar(error)
  if (!data) return falha('Anexo não encontrado.', 404)
  if (data.caminho) {
    // `download` força baixar como arquivo: um HTML anexado nunca é aberto como página.
    const r = await storage.createSignedUrl(data.caminho as string, 300, { download: data.nome as string })
    checar(r.error)
    return { ok: true, url: r.data.signedUrl as string }
  }
  const url = String(data.url ?? '')
  if (!/^https?:\/\//i.test(url)) return falha('Endereço inválido.', 422)
  return { ok: true, url }
}

export async function apagarAnexo(db: Db, storage: Storage, quem: Quem, taskId: string, anexoId: string): Promise<{ ok: true } | Falha> {
  const r = await paraApagar(db, 'kanban_anexos', quem, taskId, anexoId)
  if (!r.ok) return r
  if (r.linha.caminho) checar((await storage.remove([r.linha.caminho as string])).error)
  const { error } = await db.from('kanban_anexos').delete().eq('id', anexoId)
  checar(error)
  return { ok: true }
}
