/**
 * Marketing — guards das API routes.
 *
 * Usa o apiGuard REAL (só o Supabase é simulado). Garante que:
 *  - sem sessão → 401;
 *  - conta inativa / sem perfil → 403;
 *  - qualquer papel que não seja 'socio' (inclusive 'comercial') → 403, SEM encostar em nenhuma tabela marketing_*;
 *  - sócio passa pelo guard.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const { estado, tabelasTocadas } = vi.hoisted(() => ({
  estado: {
    user: null as { id: string } | null,
    profile: null as { role: string; ativo: boolean } | null,
  },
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

import * as campanhas from './campanhas/route'
import * as campanha from './campanhas/[id]/route'
import * as canais from './canais/route'
import * as canal from './canais/[id]/route'
import * as investimentos from './investimentos/route'
import * as investimento from './investimentos/[id]/route'
import * as orcamentos from './orcamentos/route'
import * as solicitacoes from './solicitacoes/route'
import * as solicitacao from './solicitacoes/[id]/route'
import * as respostas from './solicitacoes/[id]/respostas/route'
import * as config from './config/route'
import * as importar from './importar/route'
import * as conformidade from './campanhas/[id]/conformidade/route'

const ID = '11111111-1111-4111-8111-111111111111'
const ctx = { params: Promise.resolve({ id: ID }) }
const req = (metodo: string, corpo: unknown = {}) =>
  new NextRequest('http://localhost:3000/api/marketing/x', { method: metodo, body: JSON.stringify(corpo), headers: { 'content-type': 'application/json' } })

type Chamada = [string, () => Promise<Response>]
const CHAMADAS: Chamada[] = [
  ['GET campanhas',            () => campanhas.GET()],
  ['POST campanhas',           () => campanhas.POST(req('POST'))],
  ['PATCH campanhas/:id',      () => campanha.PATCH(req('PATCH'), ctx)],
  ['GET canais',               () => canais.GET()],
  ['POST canais',              () => canais.POST(req('POST'))],
  ['PATCH canais/:id',         () => canal.PATCH(req('PATCH'), ctx)],
  ['POST investimentos',       () => investimentos.POST(req('POST'))],
  ['PATCH investimentos/:id',  () => investimento.PATCH(req('PATCH'), ctx)],
  ['POST orcamentos',          () => orcamentos.POST(req('POST'))],
  ['POST solicitacoes',        () => solicitacoes.POST(req('POST'))],
  ['PATCH solicitacoes/:id',   () => solicitacao.PATCH(req('PATCH'), ctx)],
  ['POST solicitacoes/:id/respostas', () => respostas.POST(req('POST'), ctx)],
  ['PATCH config',             () => config.PATCH(req('PATCH'))],
  ['POST importar',            () => importar.POST(req('POST'))],
  ['PATCH campanhas/:id/conformidade', () => conformidade.PATCH(req('PATCH'), ctx)],
]

beforeEach(() => {
  estado.user = null
  estado.profile = null
  tabelasTocadas.length = 0
})

describe('sem sessão', () => {
  it.each(CHAMADAS)('%s → 401, sem tocar em tabela', async (_n, chamar) => {
    const r = await chamar()
    expect(r.status).toBe(401)
    expect(tabelasTocadas.filter(t => t.startsWith('marketing_'))).toEqual([])
  })
})

describe('conta inativa ou sem perfil', () => {
  it.each(CHAMADAS)('%s → 403', async (_n, chamar) => {
    estado.user = { id: ID }
    estado.profile = { role: 'socio', ativo: false }
    expect((await chamar()).status).toBe(403)
    estado.profile = null
    expect((await chamar()).status).toBe(403)
    expect(tabelasTocadas.filter(t => t.startsWith('marketing_'))).toEqual([])
  })
})

describe.each(['comercial', 'gerente', 'advogado', 'administrativo', 'estagiario', 'cliente'])('papel %s', (papel) => {
  it.each(CHAMADAS)(`${papel}: %s → 403, sem tocar em nenhuma tabela marketing_*`, async (_n, chamar) => {
    estado.user = { id: ID }
    estado.profile = { role: papel, ativo: true }
    const r = await chamar()
    expect(r.status).toBe(403)
    expect(tabelasTocadas.filter(t => t.startsWith('marketing_'))).toEqual([])
  })
})

describe('sócio', () => {
  it.each(CHAMADAS)('%s passa do guard (não é 401/403)', async (_n, chamar) => {
    estado.user = { id: ID }
    estado.profile = { role: 'socio', ativo: true }
    const r = await chamar()
    expect([401, 403]).not.toContain(r.status)
  })
})
