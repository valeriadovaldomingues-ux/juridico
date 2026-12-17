import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextResponse } from 'next/server'

const { mockApiGuard, filtros, linhas } = vi.hoisted(() => ({
  mockApiGuard: vi.fn(),
  filtros: [] as { campo: string; valores: unknown[] }[],
  linhas: [] as Record<string, unknown>[],
}))

// Banco de mentira: a busca chama a função processos_ids_busca e depois lê processos filtrando por status.
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    rpc: async () => ({ data: linhas.map(l => l.id), error: null }),
    from: () => {
      const c: Record<string, unknown> = {}
      c.select = () => c
      c.limit = async () => ({ data: linhas, error: null })
      c.in = (campo: string, valores: unknown[]) => { filtros.push({ campo, valores }); return c }
      return c
    },
  }),
}))

vi.mock('@/lib/auth/api-guard', () => ({
  apiGuard: mockApiGuard,
}))

import { GET } from './route'

beforeEach(() => {
  mockApiGuard.mockReset()
  filtros.length = 0
  linhas.length = 0
})

describe('GET /api/processos/busca', () => {
  it('bloqueia usuario sem permissao', async () => {
    mockApiGuard.mockResolvedValue(NextResponse.json({ error: 'Sem permissão' }, { status: 403 }))

    const res = await GET({ nextUrl: new URL('http://localhost/api/processos/busca?q=abc') } as any)
    expect(res.status).toBe(403)
  })

  it('retorna vazio quando a busca não tem mínimo de caracteres', async () => {
    mockApiGuard.mockResolvedValue({ role: 'socio', userId: 'uid' })

    const res = await GET({ nextUrl: new URL('http://localhost/api/processos/busca?q=a') } as any)
    const body = await res.json()

    expect(res.status).toBe(200)
    expect(body).toEqual([])
  })

  it('o processo substabelecido aparece na pesquisa, com o status "substabelecido" na descrição', async () => {
    mockApiGuard.mockResolvedValue({ role: 'socio', userId: 'uid' })
    linhas.push({ id: 'p9', numero_processo: '5000009-99.2025.8.13.0024', titulo: 'AÇÃO PASSADA A OUTRO ADVOGADO', area_direito: 'civil', status: 'substabelecido', cliente: { nome: 'ACME' }, partes_processo: [] })

    const res = await GET({ nextUrl: new URL('http://localhost/api/processos/busca?q=acme') } as never)
    const body = await res.json()

    const porStatus = filtros.find(f => f.campo === 'status')
    expect(porStatus?.valores).toContain('substabelecido')
    expect(JSON.stringify(body)).toContain('Status: substabelecido')
  })
})
