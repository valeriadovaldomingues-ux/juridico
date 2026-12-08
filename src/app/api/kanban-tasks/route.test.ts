import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextResponse } from 'next/server'

const { mockApiGuard, mockCreateClient } = vi.hoisted(() => ({
  mockApiGuard: vi.fn(),
  mockCreateClient: vi.fn(),
}))

vi.mock('@/lib/auth/api-guard', () => ({ apiGuard: mockApiGuard }))
vi.mock('@/lib/supabase/server', () => ({ createClient: mockCreateClient }))

import { GET, POST } from './route'

function request(url = 'http://localhost/api/kanban-tasks') {
  return new Request(url)
}

function supabaseFake() {
  const calls: Record<string, unknown> = {}
  const builder: any = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn((field: string, value: unknown) => { calls[`eq:${field}`] = value; return builder }),
    order: vi.fn().mockReturnThis(),
    limit: vi.fn((n: number) => { calls.limit = n; return Promise.resolve({ data: [], error: null }) }),
  }
  return { from: vi.fn(() => builder), calls }
}

beforeEach(() => {
  mockApiGuard.mockReset()
  mockCreateClient.mockReset()
  mockApiGuard.mockResolvedValue({ role: 'advogado', userId: 'uid-1' })
})

describe('GET /api/kanban-tasks', () => {
  it('bloqueia sem sessão/permissão', async () => {
    mockApiGuard.mockResolvedValue(NextResponse.json({ error: 'Não autorizado' }, { status: 401 }))
    const res = await GET(request())
    expect(res.status).toBe(401)
    expect(mockCreateClient).not.toHaveBeenCalled()
  })

  it('por padrão busca apenas tarefas não arquivadas, com teto de segurança', async () => {
    const supabase = supabaseFake()
    mockCreateClient.mockResolvedValue(supabase)

    await GET(request())

    expect(supabase.calls['eq:arquivado']).toBe(false)
    expect(supabase.calls.limit).toBe(2000)
  })

  it('com ?arquivadas=true busca apenas as arquivadas', async () => {
    const supabase = supabaseFake()
    mockCreateClient.mockResolvedValue(supabase)

    await GET(request('http://localhost/api/kanban-tasks?arquivadas=true'))

    expect(supabase.calls['eq:arquivado']).toBe(true)
  })
})

function supabaseCriacao(lista: Record<string, unknown> | null) {
  const inseridos: Record<string, Record<string, unknown>> = {}
  const from = vi.fn((tabela: string) => {
    const b: any = {
      select: () => b,
      eq: () => b,
      order: () => b,
      limit: () => b,
      insert: (linha: Record<string, unknown>) => { inseridos[tabela] = linha; return b },
      maybeSingle: async () => ({ data: tabela === 'trello_list_mappings' ? lista : null, error: null }),
      single: async () => ({ data: { id: 'novo', ...inseridos[tabela] }, error: null }),
    }
    return b
  })
  return { from, inseridos }
}

const criar = (corpo: Record<string, unknown>) =>
  POST(new Request('http://localhost/api/kanban-tasks', { method: 'POST', body: JSON.stringify(corpo) }) as never)

describe('POST /api/kanban-tasks — lista de destino', () => {
  const lista = { trello_list_id: 'l2', trello_list_name: 'PRAZOS CÍVEIS', posicao: 7, profile_id: null, kanban_status: 'a_fazer' }

  it('grava nome e posição da lista a partir do cadastro, não do que o navegador mandou', async () => {
    const supabase = supabaseCriacao(lista)
    mockCreateClient.mockResolvedValue(supabase)

    const res = await criar({ titulo: 'Protocolar', trello_list_id: 'l2', trello_list_nome: 'INVENTADA' })

    expect(res.status).toBe(201)
    expect(supabase.inseridos.kanban_tasks).toMatchObject({
      origem: 'manual', responsavel_id: null,
      trello_list_id: 'l2', trello_list_nome: 'PRAZOS CÍVEIS', trello_list_pos: 7,
    })
  })

  it('cartão que já nasce concluído guarda quando foi concluído', async () => {
    const supabase = supabaseCriacao(lista)
    mockCreateClient.mockResolvedValue(supabase)

    await criar({ titulo: 'Protocolar', status: 'concluido' })

    expect(supabase.inseridos.kanban_tasks.concluido_em).toEqual(expect.any(String))
  })

  it('recusa lista que não existe', async () => {
    const supabase = supabaseCriacao(null)
    mockCreateClient.mockResolvedValue(supabase)

    const res = await criar({ titulo: 'Protocolar', trello_list_id: 'xx' })

    expect(res.status).toBe(400)
    expect(supabase.inseridos.kanban_tasks).toBeUndefined()
  })

  it('com responsável, o cartão vai para a pessoa e ignora a lista', async () => {
    const supabase = supabaseCriacao(lista)
    mockCreateClient.mockResolvedValue(supabase)

    await criar({ titulo: 'Protocolar', responsavel_id: 'p1', trello_list_id: 'l2' })

    expect(supabase.inseridos.kanban_tasks).toMatchObject({ responsavel_id: 'p1', trello_list_id: null, trello_list_nome: null })
  })
})
