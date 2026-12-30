import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest, NextResponse } from 'next/server'

const guard = vi.fn()
let existentes: Array<Record<string, unknown>> = []
const inseridos: Array<Record<string, unknown>> = []
const atualizados: Array<{ id: string; patch: Record<string, unknown> }> = []

vi.mock('@/lib/auth/api-guard', () => ({ apiGuard: (...a: unknown[]) => guard(...a) }))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    from: (tabela: string) => {
      if (tabela !== 'clientes') throw new Error('tabela inesperada ' + tabela)
      return {
        select: () => ({ is: (_coluna: string, _valor: null) => ({ order: () => ({ range: async (de: number, ate: number) => ({ data: existentes.filter(c => !c.arquivado_em).slice(de, ate + 1), error: null }) }) }) }),
        insert: async (rows: Array<Record<string, unknown>>) => { inseridos.push(...rows); return { error: null } },
        update: (patch: Record<string, unknown>) => ({ eq: async (_c: string, id: string) => { atualizados.push({ id, patch }); return { error: null } } }),
      }
    },
  }),
}))

import { POST } from './route'

const pessoa = (extra: Record<string, unknown> = {}) => ({
  id: '1', linha: 2, nome: 'Fulano Novo', cpf: '44858981649', tipoPessoa: '|Cliente', natureza: 'fisica', ...extra,
})
const pedido = (body: unknown) => new NextRequest('http://x/api/importar/pessoas-easyjur', { method: 'POST', body: JSON.stringify(body) })
const LOTE = 'importado-easyjur-20261209'

beforeEach(() => {
  guard.mockReset()
  guard.mockResolvedValue({ role: 'socio', userId: 'u1' })
  existentes = []
  inseridos.length = 0
  atualizados.length = 0
})

describe('POST /api/importar/pessoas-easyjur', () => {
  it('só sócio: quem não é sócio recebe a resposta do guarda e nada é lido nem gravado', async () => {
    guard.mockResolvedValue(NextResponse.json({ error: 'Sem permissão' }, { status: 403 }))
    const res = await POST(pedido({ pessoas: [pessoa()], simular: false, lote: LOTE }))
    expect(res.status).toBe(403)
    expect(guard).toHaveBeenCalledWith(['socio'])
    expect(inseridos).toHaveLength(0)
  })

  it('simular não grava nada e devolve o resumo', async () => {
    existentes = [{ id: 'e1', nome: 'MARIA SILVA', cpf_cnpj: null, tags: [] }]
    const res = await POST(pedido({ pessoas: [pessoa(), pessoa({ id: '2', nome: 'Maria Silva', cpf: '11144477735' })], simular: true }))
    const dados = await res.json()
    expect(res.status).toBe(200)
    expect(dados.simulacao).toBe(true)
    expect(dados.resumo).toMatchObject({ novo: 1, completar: 1 })
    expect(inseridos).toHaveLength(0)
    expect(atualizados).toHaveLength(0)
  })

  it('cadastro arquivado (unificado em outro) não conta como existente', async () => {
    existentes = [{ id: 'e1', nome: 'MARIA SILVA', cpf_cnpj: null, tags: [], arquivado_em: '2026-12-30T00:00:00Z' }]
    const res = await POST(pedido({ pessoas: [pessoa({ nome: 'Maria Silva' })], simular: true }))
    expect((await res.json()).resumo).toMatchObject({ novo: 1 })
  })

  it('qualquer coisa diferente de simular:false só simula', async () => {
    await POST(pedido({ pessoas: [pessoa()], simular: 'false', lote: LOTE }))
    expect(inseridos).toHaveLength(0)
  })

  it('gravar: insere os novos com lote e etiqueta, e completa só o que estava vazio', async () => {
    existentes = [{ id: 'e1', nome: 'MARIA SILVA', cpf_cnpj: null, cidade: null, email: 'dela@x.com', tags: [] }]
    const res = await POST(pedido({
      pessoas: [pessoa(), pessoa({ id: '2', nome: 'Maria Silva', cpf: '11144477735', cidade: 'BH', email1: 'outro@x.com' })],
      simular: false, lote: LOTE,
    }))
    const dados = await res.json()
    expect(dados.gravado).toEqual({ inseridos: 1, atualizados: 1 })
    expect(inseridos[0]).toMatchObject({ nome: 'Fulano Novo', tipo_contato: 'cliente', ativo: true })
    expect(inseridos[0].tags).toContain(LOTE)
    expect(atualizados).toHaveLength(1)
    expect(atualizados[0].id).toBe('e1')
    expect(atualizados[0].patch).toMatchObject({ cidade: 'BH', cpf_cnpj: '111.444.777-35' })
    expect(atualizados[0].patch).not.toHaveProperty('email')
  })

  it('gravar exige identificador de lote válido', async () => {
    const res = await POST(pedido({ pessoas: [pessoa()], simular: false, lote: 'qualquer' }))
    expect(res.status).toBe(400)
    expect(inseridos).toHaveLength(0)
  })

  it('recusa corpo sem pessoas ou com mais de 500', async () => {
    expect((await POST(pedido({ pessoas: [], simular: true }))).status).toBe(400)
    expect((await POST(pedido({ pessoas: Array.from({ length: 501 }, () => pessoa()), simular: true }))).status).toBe(400)
  })
})
