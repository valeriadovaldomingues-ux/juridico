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
// Como no banco: a função perfis_equipe traz a equipe toda; a tabela profiles só devolve as
// linhas que o login pode ler (sócio e gerente leem todas; os demais, só a própria).
const clienteComEquipe = (podeLer: string[] = EQUIPE.map(p => p.id)) => ({
  rpc: async (nome: string) => nome === 'perfis_equipe'
    ? { data: [...EQUIPE].reverse().map(({ id, nome, role }) => ({ id, nome, role, cor_kanban: null })), error: null }
    : { data: null, error: { message: 'função desconhecida' } },
  from: () => ({ select: () => {
    const linhas = { data: EQUIPE.filter(p => podeLer.includes(p.id)), error: null }
    return { eq: () => Object.assign(Promise.resolve(linhas), { order: async () => linhas }) }
  } }),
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

  it('advogado acha os colegas, não só o próprio nome', async () => {
    mockApiGuard.mockResolvedValue({ role: 'advogado', userId: '1' })
    mockCreateClient.mockResolvedValue(clienteComEquipe(['1']))

    const res = await GET({ nextUrl: new URL('http://localhost/api/profiles/busca?q=tuane') } as any)
    const body = await res.json()

    expect(body).toEqual([{ id: '2', nome: 'Tuane Miranda', role: 'advogado', email: null }])
  })

  it('quem pode ler o e-mail continua achando por ele', async () => {
    mockApiGuard.mockResolvedValue({ role: 'socio', userId: 'uid' })
    mockCreateClient.mockResolvedValue(clienteComEquipe())

    const res = await GET({ nextUrl: new URL('http://localhost/api/profiles/busca?q=tuane@x') } as any)
    const body = await res.json()

    expect(body.map((p: { email: string }) => p.email)).toEqual(['tuane@x.com'])
  })
})
