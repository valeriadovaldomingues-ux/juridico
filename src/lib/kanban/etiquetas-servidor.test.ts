import { beforeEach, describe, expect, it } from 'vitest'
import { bancoFalso } from './testing/banco'
import { apagarEtiqueta, criarEtiqueta, definirEtiquetasDoCartao, editarEtiqueta, listarEtiquetas } from './etiquetas-servidor'

const C1 = '11111111-1111-4111-8111-111111111111'
const C2 = '22222222-2222-4222-8222-222222222222'
const beatriz = { id: 'beatriz', nome: 'Beatriz', role: 'estagiario' }
const outra   = { id: 'outra',   nome: 'Outra',   role: 'advogado' }
const socia   = { id: 'socia',   nome: 'Sócia',   role: 'socio' }

let banco: ReturnType<typeof bancoFalso>
const db = () => banco.db

beforeEach(() => {
  banco = bancoFalso({
    kanban_tasks: [{ id: C1 }, { id: C2 }],
    kanban_etiquetas: [],
    kanban_cartao_etiquetas: [],
  })
})

describe('criarEtiqueta', () => {
  it('cria com cor da paleta e guarda quem criou', async () => {
    const r = await criarEtiqueta(db(), beatriz, { nome: '  Urgente  ', cor: 'vermelho' })
    expect(r).toMatchObject({ ok: true, etiqueta: { nome: 'Urgente', cor: 'vermelho', criado_por: 'beatriz' } })
    expect(banco.tabelas.kanban_etiquetas).toHaveLength(1)
  })

  it('nome é opcional (só cor)', async () => {
    const r = await criarEtiqueta(db(), beatriz, { nome: '', cor: 'verde' })
    expect(r).toMatchObject({ ok: true, etiqueta: { nome: '', cor: 'verde' } })
  })

  it('recusa cor fora da paleta e não grava', async () => {
    const r = await criarEtiqueta(db(), beatriz, { nome: 'X', cor: '#ff0000' })
    expect(r).toMatchObject({ ok: false, status: 400 })
    expect(banco.tabelas.kanban_etiquetas).toHaveLength(0)
  })

  it('recusa etiqueta repetida (mesmo nome e mesma cor) em vez de duplicar', async () => {
    await criarEtiqueta(db(), beatriz, { nome: 'Urgente', cor: 'vermelho' })
    const r = await criarEtiqueta(db(), outra, { nome: ' urgente ', cor: 'vermelho' })
    expect(r).toMatchObject({ ok: false, status: 409 })
    expect(banco.tabelas.kanban_etiquetas).toHaveLength(1)
  })

  it('mesmo nome em outra cor é permitido', async () => {
    await criarEtiqueta(db(), beatriz, { nome: 'Urgente', cor: 'vermelho' })
    const r = await criarEtiqueta(db(), beatriz, { nome: 'Urgente', cor: 'laranja' })
    expect(r.ok).toBe(true)
  })
})

describe('listarEtiquetas', () => {
  it('devolve as etiquetas de todos, da mais antiga para a mais nova', async () => {
    await criarEtiqueta(db(), beatriz, { nome: 'A', cor: 'verde' })
    await criarEtiqueta(db(), outra, { nome: 'B', cor: 'azul' })
    const lista = await listarEtiquetas(db())
    expect(lista.map(e => e.nome)).toEqual(['A', 'B'])
  })
})

describe('editarEtiqueta', () => {
  beforeEach(async () => { await criarEtiqueta(db(), beatriz, { nome: 'Antes', cor: 'verde' }) })
  const id = () => banco.tabelas.kanban_etiquetas[0].id as string

  it('quem criou muda nome e cor', async () => {
    const r = await editarEtiqueta(db(), beatriz, id(), { nome: 'Depois', cor: 'roxo' })
    expect(r).toMatchObject({ ok: true, etiqueta: { nome: 'Depois', cor: 'roxo' } })
  })

  it('sócio também pode; outro colega não', async () => {
    expect((await editarEtiqueta(db(), socia, id(), { nome: 'Do sócio' })).ok).toBe(true)
    const r = await editarEtiqueta(db(), outra, id(), { nome: 'Invasão' })
    expect(r).toMatchObject({ ok: false, status: 403 })
    expect(banco.tabelas.kanban_etiquetas[0].nome).toBe('Do sócio')
  })

  it('cor inválida é recusada e nada muda', async () => {
    const r = await editarEtiqueta(db(), beatriz, id(), { cor: 'neon' })
    expect(r).toMatchObject({ ok: false, status: 400 })
    expect(banco.tabelas.kanban_etiquetas[0].cor).toBe('verde')
  })

  it('etiqueta que não existe', async () => {
    expect(await editarEtiqueta(db(), beatriz, '99999999-9999-4999-8999-999999999999', { nome: 'X' })).toMatchObject({ ok: false, status: 404 })
  })
})

describe('apagarEtiqueta', () => {
  it('quem criou apaga, e ela sai de todos os cartões', async () => {
    const r = await criarEtiqueta(db(), beatriz, { nome: 'Some', cor: 'rosa' })
    const id = r.ok ? r.etiqueta.id : ''
    await definirEtiquetasDoCartao(db(), C1, [id])
    await definirEtiquetasDoCartao(db(), C2, [id])
    expect((await apagarEtiqueta(db(), beatriz, id)).ok).toBe(true)
    expect(banco.tabelas.kanban_etiquetas).toHaveLength(0)
    expect(banco.tabelas.kanban_cartao_etiquetas).toHaveLength(0)
    expect(banco.tabelas.kanban_tasks).toHaveLength(2) // os cartões ficam
  })

  it('colega que não criou não apaga', async () => {
    const r = await criarEtiqueta(db(), beatriz, { nome: 'Minha', cor: 'rosa' })
    const id = r.ok ? r.etiqueta.id : ''
    expect(await apagarEtiqueta(db(), outra, id)).toMatchObject({ ok: false, status: 403 })
    expect(banco.tabelas.kanban_etiquetas).toHaveLength(1)
  })
})

describe('definirEtiquetasDoCartao', () => {
  let a = '', b = ''
  beforeEach(async () => {
    const ra = await criarEtiqueta(db(), beatriz, { nome: 'A', cor: 'verde' })
    const rb = await criarEtiqueta(db(), beatriz, { nome: 'B', cor: 'azul' })
    a = ra.ok ? ra.etiqueta.id : ''
    b = rb.ok ? rb.etiqueta.id : ''
  })

  it('põe as etiquetas no cartão e devolve a lista', async () => {
    const r = await definirEtiquetasDoCartao(db(), C1, [a, b])
    expect(r.ok && r.etiquetas.map(e => e.nome).sort()).toEqual(['A', 'B'])
  })

  it('troca o conjunto: tira as que saíram, mantém as que ficam, só mexe nesse cartão', async () => {
    await definirEtiquetasDoCartao(db(), C1, [a, b])
    await definirEtiquetasDoCartao(db(), C2, [a])
    const r = await definirEtiquetasDoCartao(db(), C1, [b])
    expect(r.ok && r.etiquetas.map(e => e.nome)).toEqual(['B'])
    const ligacoes = banco.tabelas.kanban_cartao_etiquetas.map(l => `${l.task_id}:${l.etiqueta_id === a ? 'A' : 'B'}`).sort()
    expect(ligacoes).toEqual([`${C1}:B`, `${C2}:A`])
  })

  it('lista vazia tira todas; repetidas contam uma vez', async () => {
    await definirEtiquetasDoCartao(db(), C1, [a, a, b])
    expect(banco.tabelas.kanban_cartao_etiquetas).toHaveLength(2)
    const r = await definirEtiquetasDoCartao(db(), C1, [])
    expect(r.ok && r.etiquetas).toEqual([])
    expect(banco.tabelas.kanban_cartao_etiquetas).toHaveLength(0)
  })

  it('cartão inexistente: 404; etiqueta inexistente: 400 e nada muda', async () => {
    expect(await definirEtiquetasDoCartao(db(), '99999999-9999-4999-8999-999999999999', [a])).toMatchObject({ ok: false, status: 404 })
    await definirEtiquetasDoCartao(db(), C1, [a])
    expect(await definirEtiquetasDoCartao(db(), C1, [b, 'fantasma'])).toMatchObject({ ok: false, status: 400 })
    expect(banco.tabelas.kanban_cartao_etiquetas.map(l => l.etiqueta_id)).toEqual([a])
  })

  it('o que não é lista de textos é recusado', async () => {
    expect(await definirEtiquetasDoCartao(db(), C1, 'a' as never)).toMatchObject({ ok: false, status: 400 })
    expect(await definirEtiquetasDoCartao(db(), C1, [42] as never)).toMatchObject({ ok: false, status: 400 })
  })
})
