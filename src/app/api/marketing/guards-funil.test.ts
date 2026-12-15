/**
 * Marketing — guards das rotas do FUNIL (Fase 2).
 * Diferente da Fase 1 (só sócio), o funil também é do comercial. Qualquer outro papel → 403
 * sem tocar em nenhuma tabela marketing_*. O comercial nunca passa pelas rotas financeiras.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const { estado, tabelasTocadas } = vi.hoisted(() => ({
  estado: { user: null as { id: string } | null, profile: null as { role: string; ativo: boolean } | null },
  tabelasTocadas: [] as string[],
}))

vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: estado.user } }) },
    from: (tabela: string) => {
      tabelasTocadas.push(tabela)
      const resultado = tabela === 'profiles'
        ? { data: estado.profile, error: null }
        : { data: null, error: { code: 'PGRST205', message: `Could not find the table 'public.${tabela}' in the schema cache` } }
      const chain: Record<string, unknown> = {}
      for (const m of ['select', 'insert', 'update', 'delete', 'eq', 'is', 'in', 'order', 'limit']) chain[m] = () => chain
      chain.maybeSingle = async () => resultado
      chain.single = async () => resultado
      chain.then = (ok: (v: unknown) => unknown, ko?: (e: unknown) => unknown) => Promise.resolve(resultado).then(ok, ko)
      return chain
    },
  }),
}))
vi.mock('@supabase/supabase-js', () => ({ createClient: () => ({}) }))

import * as oportunidades from './oportunidades/route'
import * as oportunidade from './oportunidades/[id]/route'
import * as interacoes from './oportunidades/[id]/interacoes/route'
import * as campanhas from './campanhas/route'
import * as investimentos from './investimentos/route'

const ID = '11111111-1111-4111-8111-111111111111'
const ctx = { params: Promise.resolve({ id: ID }) }
const corpoValido = { nome: 'Maria' }
const req = (metodo: string, corpo: unknown = corpoValido) =>
  new NextRequest('http://localhost:3000/api/marketing/x', { method: metodo, body: JSON.stringify(corpo), headers: { 'content-type': 'application/json' } })

type Chamada = [string, () => Promise<Response>]
const FUNIL: Chamada[] = [
  ['POST oportunidades',                 () => oportunidades.POST(req('POST'))],
  ['PATCH oportunidades/:id',            () => oportunidade.PATCH(req('PATCH', { telefone: '31999990000' }), ctx)],
  ['POST oportunidades/:id/interacoes',  () => interacoes.POST(req('POST', { tipo: 'nota', descricao: 'Ligou' }), ctx)],
]
const FINANCEIRAS: Chamada[] = [
  ['GET campanhas',      () => campanhas.GET()],
  ['POST investimentos', () => investimentos.POST(req('POST'))],
]

beforeEach(() => { estado.user = null; estado.profile = null; tabelasTocadas.length = 0 })

describe('funil: sem sessão', () => {
  it.each(FUNIL)('%s → 401, sem tocar em tabela', async (_n, chamar) => {
    expect((await chamar()).status).toBe(401)
    expect(tabelasTocadas.filter(t => t.startsWith('marketing_'))).toEqual([])
  })
})

describe('funil: conta inativa ou sem perfil', () => {
  it.each(FUNIL)('%s → 403', async (_n, chamar) => {
    estado.user = { id: ID }
    estado.profile = { role: 'comercial', ativo: false }
    expect((await chamar()).status).toBe(403)
    estado.profile = null
    expect((await chamar()).status).toBe(403)
    expect(tabelasTocadas.filter(t => t.startsWith('marketing_'))).toEqual([])
  })
})

describe.each(['gerente', 'advogado', 'administrativo', 'estagiario', 'cliente'])('funil: papel %s', (papel) => {
  it.each(FUNIL)(`${papel}: %s → 403, sem tocar em tabela marketing_*`, async (_n, chamar) => {
    estado.user = { id: ID }
    estado.profile = { role: papel, ativo: true }
    expect((await chamar()).status).toBe(403)
    expect(tabelasTocadas.filter(t => t.startsWith('marketing_'))).toEqual([])
  })
})

describe.each(['socio', 'comercial'])('funil: papel %s passa do guard', (papel) => {
  it.each(FUNIL)(`${papel}: %s não é 401/403`, async (_n, chamar) => {
    estado.user = { id: ID }
    estado.profile = { role: papel, ativo: true }
    expect([401, 403]).not.toContain((await chamar()).status)
  })
})

describe('o comercial continua barrado das rotas financeiras', () => {
  it.each(FINANCEIRAS)('comercial: %s → 403', async (_n, chamar) => {
    estado.user = { id: ID }
    estado.profile = { role: 'comercial', ativo: true }
    expect((await chamar()).status).toBe(403)
    expect(tabelasTocadas.filter(t => t.startsWith('marketing_'))).toEqual([])
  })
})

describe('validação antes do banco', () => {
  it('perder sem motivo é recusado com 400 e não toca no banco', async () => {
    estado.user = { id: ID }
    estado.profile = { role: 'comercial', ativo: true }
    tabelasTocadas.length = 0
    const r = await oportunidade.PATCH(req('PATCH', { etapa: 'contrato_perdido' }), ctx)
    expect(r.status).toBe(400)
    expect(tabelasTocadas.filter(t => t.startsWith('marketing_'))).toEqual([])
  })
  it('interação sem descrição é recusada com 400', async () => {
    estado.user = { id: ID }
    estado.profile = { role: 'comercial', ativo: true }
    const r = await interacoes.POST(req('POST', { tipo: 'nota', descricao: '' }), ctx)
    expect(r.status).toBe(400)
  })
  it('id que não é UUID é recusado com 400', async () => {
    estado.user = { id: ID }
    estado.profile = { role: 'comercial', ativo: true }
    const r = await oportunidade.PATCH(req('PATCH', { telefone: '1' }), { params: Promise.resolve({ id: 'abc' }) })
    expect(r.status).toBe(400)
  })
})
