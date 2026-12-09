import { beforeEach, describe, expect, it, vi } from 'vitest'

const { mockApiGuard, mockCreateClient } = vi.hoisted(() => ({
  mockApiGuard: vi.fn(),
  mockCreateClient: vi.fn(),
}))

vi.mock('@/lib/auth/api-guard', () => ({ apiGuard: mockApiGuard }))
vi.mock('@/lib/supabase/server', () => ({ createClient: mockCreateClient }))
vi.mock('@/lib/kanban-sla', () => ({
  calculateSimpleSLA: vi.fn(() => ({ sla_level: null, sla_due_at: null })),
}))

import { PATCH } from './route'

function request(body: unknown) {
  return new Request('http://localhost/api/kanban-tasks/task-1', {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
}

const LISTAS: Record<string, Record<string, unknown>> = {
  origem: { trello_list_id: 'origem', trello_list_name: 'PLANILHA DIÁRIA', posicao: 1 },
  prazos: { trello_list_id: 'prazos', trello_list_name: 'PRAZOS CÍVEIS', posicao: 7 },
}

function supabaseFake(options: { current?: Record<string, unknown> } = {}) {
  const historicoInserts: unknown[] = []
  const updates: Array<Record<string, unknown>> = []

  const taskBuilder: any = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    single: vi.fn().mockResolvedValue({
      data: options.current ?? {
        status: 'a_fazer', responsavel_id: null, tipo: null, origem: 'manual',
        data: null, prioridade: 'media', sla_due_at: null, created_at: '2026-01-01', arquivado: false,
      },
      error: null,
    }),
    update: vi.fn((payload: Record<string, unknown>) => {
      updates.push(payload)
      return taskBuilder
    }),
  }

  return {
    from: vi.fn((table: string) => {
      if (table === 'kanban_tasks') return taskBuilder
      if (table === 'kanban_historico') {
        return { insert: vi.fn((payload: unknown) => { historicoInserts.push(payload); return Promise.resolve({ error: null }) }) }
      }
      if (table === 'trello_list_mappings') {
        let id = ''
        const lista: any = {
          select: vi.fn(() => lista),
          eq: vi.fn((_c: string, v: string) => { id = v; return lista }),
          maybeSingle: vi.fn(async () => ({ data: LISTAS[id] ?? null, error: null })),
        }
        return lista
      }
      throw new Error(`tabela inesperada: ${table}`)
    }),
    historicoInserts,
    updates,
  }
}

beforeEach(() => {
  mockApiGuard.mockReset()
  mockCreateClient.mockReset()
  mockApiGuard.mockResolvedValue({ role: 'socio', userId: 'uid-socio' })
})

describe('PATCH /api/kanban-tasks/:id — arquivamento', () => {
  it('arquivar preenche arquivado_em/arquivado_por e registra histórico', async () => {
    const supabase = supabaseFake()
    mockCreateClient.mockResolvedValue(supabase)

    await PATCH(request({ arquivado: true }), { params: Promise.resolve({ id: 'task-1' }) })

    expect(supabase.updates[0]).toMatchObject({ arquivado: true, arquivado_por: 'uid-socio' })
    expect(supabase.updates[0].arquivado_em).toEqual(expect.any(String))
    expect(supabase.historicoInserts[0]).toMatchObject({ acao: 'arquivamento' })
  })

  it('restaurar limpa arquivado_em/arquivado_por e registra histórico', async () => {
    const supabase = supabaseFake({
      current: {
        status: 'a_fazer', responsavel_id: null, tipo: null, origem: 'manual',
        data: null, prioridade: 'media', sla_due_at: null, created_at: '2026-01-01', arquivado: true,
      },
    })
    mockCreateClient.mockResolvedValue(supabase)

    await PATCH(request({ arquivado: false }), { params: Promise.resolve({ id: 'task-1' }) })

    expect(supabase.updates[0]).toMatchObject({ arquivado: false, arquivado_em: null, arquivado_por: null })
    expect(supabase.historicoInserts[0]).toMatchObject({ acao: 'restauracao' })
  })

  it('não registra histórico quando o valor de arquivado não muda', async () => {
    const supabase = supabaseFake()
    mockCreateClient.mockResolvedValue(supabase)

    await PATCH(request({ arquivado: false }), { params: Promise.resolve({ id: 'task-1' }) })

    expect(supabase.historicoInserts).toHaveLength(0)
  })
})

describe('PATCH /api/kanban-tasks/:id: arrastar para uma lista ou para "Sem responsável"', () => {
  const doTrello = (extra: Record<string, unknown> = {}) => ({
    status: 'a_fazer', responsavel_id: 'uid-deb', tipo: null, origem: 'trello', data: null, prioridade: 'media',
    sla_due_at: null, created_at: '2026-01-01', arquivado: false, trello_list_id: 'origem', trello_lista_vista: null, ...extra,
  })
  const mover = async (current: Record<string, unknown>, body: unknown) => {
    const supabase = supabaseFake({ current })
    mockCreateClient.mockResolvedValue(supabase)
    const res = await PATCH(request(body) as never, { params: Promise.resolve({ id: 'task-1' }) })
    return { res, supabase }
  }

  it('para uma lista: sai da pessoa, ganha o nome da lista e guarda a lista em que estava no Trello', async () => {
    const { supabase } = await mover(doTrello(), { destino_coluna: '__list__prazos' })
    expect(supabase.updates[0]).toMatchObject({
      responsavel_id: null, trello_list_id: 'prazos', trello_list_nome: 'PRAZOS CÍVEIS', trello_list_pos: 7, trello_lista_vista: 'origem',
    })
    expect(supabase.historicoInserts[0]).toMatchObject({ acao: 'responsavel', de_responsavel_id: 'uid-deb', para_responsavel_id: null })
  })

  it('mover de novo mantém a lembrança da lista do Trello; voltar para ela apaga a marca', async () => {
    const movido = doTrello({ responsavel_id: null, trello_list_id: 'prazos', trello_lista_vista: 'origem' })
    const semDono = await mover(movido, { destino_coluna: '__unassigned__' })
    expect(semDono.supabase.updates[0]).toMatchObject({ responsavel_id: null, trello_list_nome: null, trello_lista_vista: 'origem' })
    expect(semDono.supabase.updates[0]).not.toHaveProperty('trello_list_id')
    const voltou = await mover(movido, { destino_coluna: '__list__origem' })
    expect(voltou.supabase.updates[0]).toMatchObject({ trello_list_id: 'origem', trello_lista_vista: null })
    expect(voltou.supabase.historicoInserts[0]).toMatchObject({ acao: 'edicao' })
  })

  it('cartão que não veio do Trello não precisa de marca', async () => {
    const { supabase } = await mover(doTrello({ origem: 'automacao' }), { destino_coluna: '__list__prazos' })
    expect(supabase.updates[0]).toMatchObject({ trello_list_id: 'prazos', trello_lista_vista: null })
  })

  it('lista que não existe: recusa e não grava', async () => {
    const { res, supabase } = await mover(doTrello(), { destino_coluna: '__list__sumiu' })
    expect(res.status).toBe(400)
    expect(supabase.updates).toHaveLength(0)
  })
})
