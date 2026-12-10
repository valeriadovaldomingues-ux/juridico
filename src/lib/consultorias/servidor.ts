// Consultorias: o pedido, os e-mails recebidos, as respostas dadas e os arquivos, por consultoria e por cliente.
// Gravação só pelo servidor (service role); a RLS deixa a equipe ativa apenas ler. Mesmo desenho dos anexos do Kanban:
// o arquivo vai do navegador direto para o Storage por URL assinada (uma função da Vercel só recebe ~4,5 MB) e só
// aparece depois que o servidor confere que ele chegou.

import { randomUUID } from 'node:crypto'
import { nomeSeguro } from '@/lib/portal-cliente/envios'
import type { Db, Falha, Quem, Storage } from '@/lib/kanban/conversa'
import {
  MAX_AREA, MAX_ASSUNTO, MAX_BYTES, MAX_DESCRICAO, MAX_TEXTO, MAX_TITULO,
  ehCategoriaAnexo, ehStatus, ehTipoRegistro, podeApagarConsultoria, podeApagarItem,
  type AnexoConsultoria, type ConsultoriaCompleta, type ConsultoriaResumo, type RegistroConsultoria,
} from './tipos'

export const BUCKET_CONSULTORIAS = 'consultorias-anexos'

const falha = (erro: string, status: number): Falha => ({ ok: false, erro, status })
const checar = (error: { message: string } | null | undefined) => { if (error) throw new Error(error.message) }
const agora = () => new Date().toISOString()
const hojeBR = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' })
const ehUuidOuId = (v: unknown): v is string => typeof v === 'string' && v.length > 0

/** Texto livre de uma linha: tira quebras e espaços repetidos. */
const linha = (v: unknown, max: number) =>
  typeof v === 'string' ? v.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max).trim() : ''

/** Data ISO (AAAA-MM-DD) que existe de verdade no calendário, ou null. */
function dataValida(v: unknown): string | null {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null
  const d = new Date(`${v}T12:00:00Z`)
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v ? null : v
}

async function existe(db: Db, tabela: string, id: string): Promise<boolean> {
  const { data, error } = await db.from(tabela).select('id').eq('id', id).maybeSingle()
  checar(error)
  return !!data
}

async function nomesPor(db: Db, tabela: 'clientes' | 'profiles', ids: Array<string | null>): Promise<Map<string, string>> {
  const unicos = [...new Set(ids.filter((i): i is string => !!i))]
  if (unicos.length === 0) return new Map()
  const { data, error } = await db.from(tabela).select('id, nome').in('id', unicos)
  checar(error)
  return new Map((data ?? []).map((r: { id: string; nome: string }) => [r.id, r.nome]))
}

type EntradaConsultoria = {
  titulo?: unknown; cliente_id?: unknown; area?: unknown; descricao?: unknown
  responsavel_id?: unknown; data_pedido?: unknown; status?: unknown
}

export async function criarConsultoria(db: Db, quem: Quem, e: EntradaConsultoria): Promise<{ ok: true; id: string } | Falha> {
  const titulo = linha(e.titulo, MAX_TITULO)
  if (!titulo) return falha('Escreva o assunto da consultoria.', 400)
  if (!ehUuidOuId(e.cliente_id)) return falha('Escolha o cliente.', 400)
  if (!(await existe(db, 'clientes', e.cliente_id))) return falha('Cliente não encontrado.', 404)

  let responsavel: string | null = null
  if (ehUuidOuId(e.responsavel_id)) {
    if (!(await existe(db, 'profiles', e.responsavel_id))) return falha('Responsável não encontrado.', 404)
    responsavel = e.responsavel_id
  }
  const dataPedido = e.data_pedido == null || e.data_pedido === '' ? hojeBR() : dataValida(e.data_pedido)
  if (!dataPedido) return falha('Data do pedido inválida.', 400)
  const descricao = typeof e.descricao === 'string' ? e.descricao.trim() : ''
  if (descricao.length > MAX_DESCRICAO) return falha('Descrição longa demais.', 413)

  const { data, error } = await db.from('consultorias').insert({
    titulo, cliente_id: e.cliente_id, area: linha(e.area, MAX_AREA) || null, descricao: descricao || null,
    responsavel_id: responsavel, data_pedido: dataPedido, status: 'em_andamento',
    criado_por: quem.id, atualizado_em: agora(),
  }).select('id').single()
  checar(error)
  return { ok: true, id: data.id as string }
}

export async function listarConsultorias(db: Db, opcoes: { incluirArquivadas?: boolean } = {}): Promise<ConsultoriaResumo[]> {
  const { data, error } = await db.from('consultorias')
    .select('id, titulo, area, status, cliente_id, responsavel_id, data_pedido, atualizado_em, criado_em')
    .order('atualizado_em', { ascending: false })
  checar(error)
  const linhas = ((data ?? []) as Array<Record<string, unknown>>).filter(c => opcoes.incluirArquivadas || c.status !== 'arquivada')
  if (linhas.length === 0) return []

  const ids = linhas.map(c => c.id as string)
  const [clientes, pessoas, regs, anexos] = await Promise.all([
    nomesPor(db, 'clientes', linhas.map(c => c.cliente_id as string | null)),
    nomesPor(db, 'profiles', linhas.map(c => c.responsavel_id as string | null)),
    db.from('consultoria_registros').select('consultoria_id').in('consultoria_id', ids),
    db.from('consultoria_anexos').select('consultoria_id').in('consultoria_id', ids).eq('pronto', true),
  ])
  checar(regs.error); checar(anexos.error)
  const contar = (rows: Array<{ consultoria_id: string }> | null) => {
    const m = new Map<string, number>()
    for (const r of rows ?? []) m.set(r.consultoria_id, (m.get(r.consultoria_id) ?? 0) + 1)
    return m
  }
  const nRegs = contar(regs.data), nAnexos = contar(anexos.data)

  return linhas.map(c => ({
    id: c.id as string, titulo: c.titulo as string, area: (c.area as string | null) ?? null,
    status: c.status as ConsultoriaResumo['status'],
    cliente_id: (c.cliente_id as string | null) ?? null, cliente_nome: clientes.get(c.cliente_id as string) ?? null,
    responsavel_id: (c.responsavel_id as string | null) ?? null, responsavel_nome: pessoas.get(c.responsavel_id as string) ?? null,
    data_pedido: c.data_pedido as string, atualizado_em: c.atualizado_em as string, criado_em: c.criado_em as string,
    registros: nRegs.get(c.id as string) ?? 0, anexos: nAnexos.get(c.id as string) ?? 0,
  }))
}

export async function obterConsultoria(db: Db, id: string): Promise<ConsultoriaCompleta | null> {
  const { data: c, error } = await db.from('consultorias')
    .select('id, titulo, area, descricao, status, cliente_id, responsavel_id, data_pedido, concluida_em, criado_por, atualizado_em, criado_em')
    .eq('id', id).maybeSingle()
  checar(error)
  if (!c) return null

  const [clientes, pessoas, regs, anexos] = await Promise.all([
    nomesPor(db, 'clientes', [c.cliente_id]),
    nomesPor(db, 'profiles', [c.responsavel_id]),
    db.from('consultoria_registros').select('id, tipo, assunto, texto, data_ref, autor_id, autor_nome, criado_em').eq('consultoria_id', id),
    db.from('consultoria_anexos').select('id, categoria, nome, tamanho, autor_id, autor_nome, criado_em').eq('consultoria_id', id).eq('pronto', true).order('criado_em', { ascending: false }),
  ])
  checar(regs.error); checar(anexos.error)

  const registros: RegistroConsultoria[] = ((regs.data ?? []) as RegistroConsultoria[])
    .map(r => ({ id: r.id, tipo: r.tipo, assunto: r.assunto ?? null, texto: r.texto, data_ref: r.data_ref, autor_id: r.autor_id ?? null, autor_nome: r.autor_nome, criado_em: r.criado_em }))
    .sort((a, b) => (a.data_ref === b.data_ref ? b.criado_em.localeCompare(a.criado_em) : b.data_ref.localeCompare(a.data_ref)))
  return {
    id: c.id, titulo: c.titulo, area: c.area ?? null, descricao: c.descricao ?? null, status: c.status,
    cliente_id: c.cliente_id ?? null, cliente_nome: clientes.get(c.cliente_id) ?? null,
    responsavel_id: c.responsavel_id ?? null, responsavel_nome: pessoas.get(c.responsavel_id) ?? null,
    data_pedido: c.data_pedido, concluida_em: c.concluida_em ?? null, criado_por: c.criado_por ?? null,
    atualizado_em: c.atualizado_em, criado_em: c.criado_em,
    registros,
    // Campos escolhidos um a um: o caminho do arquivo no Storage nunca vai para a tela.
    anexos: ((anexos.data ?? []) as AnexoConsultoria[]).map(a => ({
      id: a.id, categoria: a.categoria, nome: a.nome, tamanho: a.tamanho ?? null, autor_id: a.autor_id ?? null, autor_nome: a.autor_nome, criado_em: a.criado_em,
    })),
  }
}

export async function editarConsultoria(db: Db, _quem: Quem, id: string, e: EntradaConsultoria): Promise<{ ok: true } | Falha> {
  if (!(await existe(db, 'consultorias', id))) return falha('Consultoria não encontrada.', 404)
  const m: Record<string, unknown> = {}

  if (e.titulo !== undefined) {
    const titulo = linha(e.titulo, MAX_TITULO)
    if (!titulo) return falha('Escreva o assunto da consultoria.', 400)
    m.titulo = titulo
  }
  if (e.status !== undefined) {
    if (!ehStatus(e.status)) return falha('Situação inválida.', 400)
    m.status = e.status
    m.concluida_em = e.status === 'concluida' ? agora() : null
  }
  if (e.cliente_id !== undefined) {
    if (!ehUuidOuId(e.cliente_id)) return falha('Escolha o cliente.', 400)
    if (!(await existe(db, 'clientes', e.cliente_id))) return falha('Cliente não encontrado.', 404)
    m.cliente_id = e.cliente_id
  }
  if (e.responsavel_id !== undefined) {
    if (ehUuidOuId(e.responsavel_id)) {
      if (!(await existe(db, 'profiles', e.responsavel_id))) return falha('Responsável não encontrado.', 404)
      m.responsavel_id = e.responsavel_id
    } else m.responsavel_id = null
  }
  if (e.area !== undefined) m.area = linha(e.area, MAX_AREA) || null
  if (e.descricao !== undefined) {
    const d = typeof e.descricao === 'string' ? e.descricao.trim() : ''
    if (d.length > MAX_DESCRICAO) return falha('Descrição longa demais.', 413)
    m.descricao = d || null
  }
  if (e.data_pedido !== undefined) {
    const d = dataValida(e.data_pedido)
    if (!d) return falha('Data do pedido inválida.', 400)
    m.data_pedido = d
  }
  if (Object.keys(m).length === 0) return { ok: true }

  const { error } = await db.from('consultorias').update({ ...m, atualizado_em: agora() }).eq('id', id)
  checar(error)
  return { ok: true }
}

async function tocar(db: Db, id: string) {
  const { error } = await db.from('consultorias').update({ atualizado_em: agora() }).eq('id', id)
  checar(error)
}

export async function adicionarRegistro(
  db: Db, quem: Quem, consultoriaId: string, e: { tipo?: unknown; assunto?: unknown; texto?: unknown; data_ref?: unknown },
): Promise<{ ok: true; id: string } | Falha> {
  if (!ehTipoRegistro(e.tipo)) return falha('Escolha o tipo do registro.', 400)
  const texto = typeof e.texto === 'string' ? e.texto.trim() : ''
  if (!texto) return falha('Cole ou escreva o texto.', 400)
  if (texto.length > MAX_TEXTO) return falha('Texto longo demais. Anexe como arquivo.', 413)
  const dataRef = e.data_ref == null || e.data_ref === '' ? hojeBR() : dataValida(e.data_ref)
  if (!dataRef) return falha('Data inválida.', 400)
  if (!(await existe(db, 'consultorias', consultoriaId))) return falha('Consultoria não encontrada.', 404)

  const { data, error } = await db.from('consultoria_registros').insert({
    consultoria_id: consultoriaId, tipo: e.tipo, assunto: linha(e.assunto, MAX_ASSUNTO) || null, texto, data_ref: dataRef,
    autor_id: quem.id, autor_nome: quem.nome,
  }).select('id').single()
  checar(error)
  await tocar(db, consultoriaId)
  return { ok: true, id: data.id as string }
}

/** Acha um item da consultoria e confere se `quem` pode apagá-lo. */
async function paraApagar(db: Db, tabela: 'consultoria_registros' | 'consultoria_anexos', quem: Quem, consultoriaId: string, id: string) {
  const { data, error } = await db.from(tabela).select('*').eq('id', id).eq('consultoria_id', consultoriaId).maybeSingle()
  checar(error)
  if (!data) return falha('Não encontrado.', 404)
  if (!podeApagarItem(data as { autor_id: string | null }, quem)) return falha('Só quem enviou, o gerente ou um sócio pode apagar.', 403)
  return { ok: true as const, linha: data as Record<string, unknown> }
}

export async function apagarRegistro(db: Db, quem: Quem, consultoriaId: string, id: string): Promise<{ ok: true } | Falha> {
  const r = await paraApagar(db, 'consultoria_registros', quem, consultoriaId, id)
  if (!r.ok) return r
  const { error } = await db.from('consultoria_registros').delete().eq('id', id)
  checar(error)
  return { ok: true }
}

export async function solicitarAnexo(
  db: Db, storage: Storage, quem: Quem, consultoriaId: string,
  e: { nome?: unknown; tamanho?: unknown; tipo?: unknown; categoria?: unknown },
): Promise<{ ok: true; anexoId: string; caminho: string; token: string } | Falha> {
  const nome = typeof e.nome === 'string' ? e.nome.trim().slice(0, 255) : ''
  if (!nome) return falha('Arquivo inválido.', 400)
  if (typeof e.tamanho !== 'number' || !Number.isFinite(e.tamanho) || e.tamanho <= 0) return falha('Arquivo vazio.', 400)
  if (e.tamanho > MAX_BYTES) return falha('O arquivo passa de 50 MB.', 413)
  if (!(await existe(db, 'consultorias', consultoriaId))) return falha('Consultoria não encontrada.', 404)

  const caminho = `${consultoriaId}/${randomUUID()}-${nomeSeguro(nome)}`
  const assinado = await storage.createSignedUploadUrl(caminho)
  checar(assinado.error)
  const { data, error } = await db.from('consultoria_anexos').insert({
    consultoria_id: consultoriaId, nome, caminho, tamanho: e.tamanho, tipo_mime: typeof e.tipo === 'string' ? e.tipo.slice(0, 150) : null,
    categoria: ehCategoriaAnexo(e.categoria) ? e.categoria : 'outro',
    autor_id: quem.id, autor_nome: quem.nome, pronto: false,
  }).select('id').single()
  checar(error)
  return { ok: true, anexoId: data.id as string, caminho, token: assinado.data.token as string }
}

export async function confirmarAnexo(db: Db, storage: Storage, quem: Quem, consultoriaId: string, anexoId: string): Promise<{ ok: true } | Falha> {
  const { data, error } = await db.from('consultoria_anexos').select('id, caminho, autor_id').eq('id', anexoId).eq('consultoria_id', consultoriaId).maybeSingle()
  checar(error)
  if (!data || data.autor_id !== quem.id) return falha('Anexo não encontrado.', 404)
  const caminho = data.caminho as string
  const corte = caminho.lastIndexOf('/')
  const lista = await storage.list(caminho.slice(0, corte), { search: caminho.slice(corte + 1), limit: 5 })
  checar(lista.error)
  const achado = (lista.data ?? []).find((i: { name: string }) => i.name === caminho.slice(corte + 1))
  const tamanho = Number(achado?.metadata?.size ?? 0)
  if (!(tamanho > 0)) return falha('O arquivo não chegou. Tente enviar de novo.', 409)
  const up = await db.from('consultoria_anexos').update({ pronto: true, tamanho }).eq('id', anexoId)
  checar(up.error)
  await tocar(db, consultoriaId)
  return { ok: true }
}

export async function linkDoAnexo(db: Db, storage: Storage, consultoriaId: string, anexoId: string): Promise<{ ok: true; url: string } | Falha> {
  const { data, error } = await db.from('consultoria_anexos').select('nome, caminho').eq('id', anexoId).eq('consultoria_id', consultoriaId).eq('pronto', true).maybeSingle()
  checar(error)
  if (!data) return falha('Anexo não encontrado.', 404)
  // `download` força baixar como arquivo: um HTML anexado nunca é aberto como página.
  const r = await storage.createSignedUrl(data.caminho as string, 300, { download: data.nome as string })
  checar(r.error)
  return { ok: true, url: r.data.signedUrl as string }
}

export async function apagarAnexo(db: Db, storage: Storage, quem: Quem, consultoriaId: string, anexoId: string): Promise<{ ok: true } | Falha> {
  const r = await paraApagar(db, 'consultoria_anexos', quem, consultoriaId, anexoId)
  if (!r.ok) return r
  checar((await storage.remove([r.linha.caminho as string])).error)
  const { error } = await db.from('consultoria_anexos').delete().eq('id', anexoId)
  checar(error)
  return { ok: true }
}

/** Apaga a consultoria inteira, com registros, anexos e arquivos. Definitivo; só sócio. */
export async function apagarConsultoria(db: Db, storage: Storage, quem: Quem, id: string): Promise<{ ok: true } | Falha> {
  if (!podeApagarConsultoria(quem.role)) return falha('Só sócio apaga uma consultoria inteira. Para tirar da lista, use "Arquivar".', 403)
  if (!(await existe(db, 'consultorias', id))) return falha('Consultoria não encontrada.', 404)

  const { data, error } = await db.from('consultoria_anexos').select('caminho').eq('consultoria_id', id)
  checar(error)
  const caminhos = ((data ?? []) as Array<{ caminho: string | null }>).map(a => a.caminho).filter((c): c is string => !!c)
  if (caminhos.length > 0) checar((await storage.remove(caminhos)).error)

  checar((await db.from('consultoria_anexos').delete().eq('consultoria_id', id)).error)
  checar((await db.from('consultoria_registros').delete().eq('consultoria_id', id)).error)
  checar((await db.from('consultorias').delete().eq('id', id)).error)
  return { ok: true }
}
