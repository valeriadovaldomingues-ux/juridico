import { beforeEach, describe, expect, it, vi } from 'vitest'

const sync = vi.fn(async () => ({}))
const estado = { userId: '', integracao: true }
vi.mock('@/lib/trello/historico-recente', () => ({ importarRecentes: async () => {} }))
vi.mock('@/lib/trello/sync', () => ({ syncTrelloBoard: (...a: unknown[]) => sync(...(a as [])), liberarSincronizacoesTravadas: async () => {} }))
vi.mock('@/lib/auth/api-guard', () => ({ apiGuard: async () => ({ userId: estado.userId, role: 'advogado' }) }))
vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    from: (tabela: string) => {
      let status = ''
      const q = {
        select: () => q, order: () => q, limit: () => q,
        eq: (c: string, v: string) => { if (c === 'status') status = v; return q },
        maybeSingle: async () => ({ data: tabela === 'trello_integrations' ? (estado.integracao ? { id: 'i1' } : null) : status === 'sucesso' ? null : null }),
      }
      return q
    },
  }),
}))

import { POST } from './route'

const chamar = () => POST(new Request('http://teste/api/kanban/sincronizar', { method: 'POST', body: JSON.stringify({ manual: true }) }))
const forcou = () => (sync.mock.calls.at(-1) as unknown as [string, string, unknown, { forcar: boolean }])[3].forcar

describe('POST /api/kanban/sincronizar', () => {
  beforeEach(() => { sync.mockClear(); estado.integracao = true })

  it('só a Valéria consegue forçar o Trello sobre o PEDV', async () => {
    estado.userId = 'a7eccddf-443a-408d-be21-23a285093fca'
    await chamar()
    expect(forcou()).toBe(true)
  })

  it('para os demais, mesmo pedindo, a atualização preserva o que foi mudado no PEDV', async () => {
    estado.userId = '80be07bd-e23a-4ece-aa02-a7cde54bf6c7'
    await chamar()
    expect(forcou()).toBe(false)
  })

  it('com o Trello desligado (integração inativa) não sincroniza nada e avisa a tela', async () => {
    estado.userId = 'a7eccddf-443a-408d-be21-23a285093fca'
    estado.integracao = false
    const res = await chamar()
    expect(await res.json()).toEqual({ status: 'sem_integracao' })
    expect(sync).not.toHaveBeenCalled()
  })
})
