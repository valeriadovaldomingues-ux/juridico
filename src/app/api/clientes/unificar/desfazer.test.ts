import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextResponse } from 'next/server'

const { mockApiGuard, mockRpc } = vi.hoisted(() => ({ mockApiGuard: vi.fn(), mockRpc: vi.fn() }))
vi.mock('@/lib/auth/api-guard', () => ({ apiGuard: mockApiGuard }))
vi.mock('@/lib/supabase/service', () => ({ createServiceClient: () => ({ rpc: mockRpc }) }))

import { POST } from './desfazer/route'

const ID = '33333333-3333-4333-8333-333333333333'
const post = (body: unknown) => POST(new Request('http://localhost/x', { method: 'POST', body: JSON.stringify(body) }))

beforeEach(() => {
  mockApiGuard.mockReset().mockResolvedValue({ role: 'socio', userId: 'socia-1' })
  mockRpc.mockReset()
})

describe('desfazer unificação (API)', () => {
  it('sócio e equipe jurídica; os demais não', async () => {
    mockApiGuard.mockResolvedValue(NextResponse.json({ error: 'Sem permissão' }, { status: 403 }))
    expect((await post({ id: ID })).status).toBe(403)
    expect(mockApiGuard).toHaveBeenCalledWith(['socio', 'advogado', 'gerente', 'estagiario'])
    expect(mockRpc).not.toHaveBeenCalled()
  })

  it('desfaz em nome de quem está logado e devolve o que não voltou', async () => {
    mockRpc.mockResolvedValue({ data: { nao_voltaram: 0, campos_mantidos: ['telefone'] }, error: null })
    const res = await post({ id: ID })
    expect(mockRpc).toHaveBeenCalledWith('desfazer_unificacao', { p_id: ID, p_usuario: 'socia-1' })
    expect((await res.json()).campos_mantidos).toEqual(['telefone'])
  })
})
