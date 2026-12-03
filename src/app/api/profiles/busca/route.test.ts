import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextResponse } from 'next/server'

const { mockApiGuard, mockCreateClient } = vi.hoisted(() => ({
  mockApiGuard: vi.fn(),
  mockCreateClient: vi.fn(),
}))

vi.mock('@/lib/auth/api-guard', () => ({
  apiGuard: mockApiGuard,
}))

vi.mock('@/lib/supabase/server', () => ({
  createClient: mockCreateClient,
}))

import { GET } from './route'

beforeEach(() => {
  mockApiGuard.mockReset()
  mockCreateClient.mockReset()
})

const EQUIPE = [
  { id: '1', nome: 'Débora Brito', email: 'debora@x.com', role: 'advogado' },
  { id: '2', nome: 'Tuane Miranda', email: 'tuane@x.com', role: 'advogado' },
]
const clienteComEquipe = () => ({
  from: () => ({ select: () => ({ eq: () => ({ order: async () => ({ data: EQUIPE, error: null }) }) }) }),
})

describe('GET /api/profiles/busca', () => {
  it('bloqueia usuario sem permissao', async () => {
    mockApiGuard.mockResolvedValue(NextResponse.json({ error: 'Sem permissão' }, { status: 403 }))

    const res = await GET({ nextUrl: new URL('http://localhost/api/profiles/busca?q=mar') } as any)
    expect(res.status).toBe(403)
  })

  it('retorna vazio quando a busca não tem mínimo de caracteres', async () => {
    mockApiGuard.mockResolvedValue({ role: 'socio', userId: 'uid' })

    const res = await GET({ nextUrl: new URL('http://localhost/api/profiles/busca?q=a') } as any)
    const body = await res.json()

    expect(res.status).toBe(200)
    expect(body).toEqual([])
  })

  it('busca vazia lista a equipe ativa (para escolher sem digitar)', async () => {
    mockApiGuard.mockResolvedValue({ role: 'socio', userId: 'uid' })
    mockCreateClient.mockResolvedValue(clienteComEquipe())

    const res = await GET({ nextUrl: new URL('http://localhost/api/profiles/busca?q=&limit=20') } as any)
    const body = await res.json()

    expect(res.status).toBe(200)
    expect(body.map((p: { nome: string }) => p.nome)).toEqual(['Débora Brito', 'Tuane Miranda'])
  })

  it('com 2+ letras filtra sem acento', async () => {
    mockApiGuard.mockResolvedValue({ role: 'socio', userId: 'uid' })
    mockCreateClient.mockResolvedValue(clienteComEquipe())

    const res = await GET({ nextUrl: new URL('http://localhost/api/profiles/busca?q=debora') } as any)
    const body = await res.json()

    expect(body.map((p: { nome: string }) => p.nome)).toEqual(['Débora Brito'])
  })
})
