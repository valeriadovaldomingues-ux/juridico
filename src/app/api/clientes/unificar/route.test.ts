import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextResponse } from 'next/server'

const { mockApiGuard, mockRpc, mockFrom } = vi.hoisted(() => ({ mockApiGuard: vi.fn(), mockRpc: vi.fn(), mockFrom: vi.fn() }))
vi.mock('@/lib/auth/api-guard', () => ({ apiGuard: mockApiGuard }))
vi.mock('@/lib/supabase/service', () => ({ createServiceClient: () => ({ rpc: mockRpc, from: mockFrom }) }))

import { GET, POST } from './route'

const FICA = '11111111-1111-4111-8111-111111111111'
const SAI = '22222222-2222-4222-8222-222222222222'
const get = (q: string) => GET(new Request(`http://localhost/api/clientes/unificar${q}`))
const post = (body: unknown) => POST(new Request('http://localhost/api/clientes/unificar', { method: 'POST', body: JSON.stringify(body) }))

/** Consulta encadeável que resolve para `data`, qualquer que seja o filtro usado. */
function consulta(data: unknown) {
  const q: Record<string, unknown> = { then: (ok: (v: unknown) => unknown) => Promise.resolve({ data, error: null }).then(ok) }
  for (const m of ['select', 'order', 'limit', 'in', 'eq']) q[m] = () => q
  return q
}

beforeEach(() => {
  mockApiGuard.mockReset().mockResolvedValue({ role: 'socio', userId: 'socia-1' })
  mockRpc.mockReset()
  mockFrom.mockReset()
})

describe('unificar clientes (API)', () => {
  it('advogado: não vê o valor das horas e é barrado se houver acesso ativo ao portal', async () => {
    mockApiGuard.mockResolvedValue({ role: 'advogado', userId: 'adv-1' })
    mockRpc.mockResolvedValue({ data: { divergencias: [], preencher: {}, bloqueios: [], horas_faturadas: { quantidade: 2, valor: 900 } }, error: null })
    mockFrom.mockImplementation((t: string) => consulta(t === 'portal_acessos' ? [{ id: 'acesso-1' }] : []))
    const corpo = await (await get(`?fica=${FICA}&sai=${SAI}`)).json()
    expect(corpo.previa.horas_faturadas).toEqual({ quantidade: 2 })
    expect(corpo.previa.bloqueios[0]).toContain('só sócio')
  })

  it('sócio e equipe jurídica; os demais não', async () => {
    mockApiGuard.mockResolvedValue(NextResponse.json({ error: 'Sem permissão' }, { status: 403 }))
    expect((await get(`?fica=${FICA}&sai=${SAI}`)).status).toBe(403)
    expect((await post({ fica: FICA, sai: SAI, codigo: 'x', confirmo: true })).status).toBe(403)
    expect(mockApiGuard).toHaveBeenCalledWith(['socio', 'advogado', 'gerente', 'estagiario'])
    expect(mockRpc).not.toHaveBeenCalled()
  })

  it('mostra a prévia sem gravar, com o nome no lugar do código do responsável', async () => {
    mockRpc.mockResolvedValue({ data: { divergencias: [{ campo: 'responsavel_id', fica: 'p1', sai: 'p2' }], preencher: {} }, error: null })
    mockFrom.mockImplementation((t: string) => consulta(t === 'profiles' ? [{ id: 'p1', nome: 'Tuane' }, { id: 'p2', nome: 'Débora' }] : []))
    const corpo = await (await get(`?fica=${FICA}&sai=${SAI}`)).json()
    expect(mockRpc).toHaveBeenCalledWith('unificacao_prever', { p_fica: FICA, p_sai: SAI })
    expect(corpo.previa.divergencias[0]).toEqual({ campo: 'responsavel_id', fica: 'Tuane', sai: 'Débora' })
  })

  it('sem a confirmação de que é o mesmo cliente, não unifica', async () => {
    const res = await post({ fica: FICA, sai: SAI, codigo: 'abc', escolhas: {} })
    expect(res.status).toBe(400)
    expect(mockRpc).not.toHaveBeenCalled()
  })

  it('unifica registrando quem pediu (o usuário da sessão, não o que vier na tela)', async () => {
    mockRpc.mockResolvedValue({ data: 'registro-1', error: null })
    const res = await post({ fica: FICA, sai: SAI, codigo: 'abc', escolhas: { email: 'sai' }, confirmo: true, usuario: 'outro' })
    expect(res.status).toBe(200)
    expect(mockRpc).toHaveBeenCalledWith('unificar_clientes', { p_fica: FICA, p_sai: SAI, p_escolhas: { email: 'sai' }, p_usuario: 'socia-1', p_codigo: 'abc' })
  })

  it('devolve o motivo quando o banco recusa', async () => {
    mockRpc.mockResolvedValue({ data: null, error: { message: 'CPF/CNPJ diferentes: não unificar.' } })
    const res = await post({ fica: FICA, sai: SAI, codigo: 'abc', confirmo: true })
    expect(res.status).toBe(400)
    expect((await res.json()).error).toContain('CPF/CNPJ diferentes')
  })

  it('recusa identificador inválido', async () => {
    expect((await get(`?fica=abc&sai=${SAI}`)).status).toBe(400)
    expect(mockRpc).not.toHaveBeenCalled()
  })

  it('lista o histórico com os nomes dos cadastros e o que foi movido', async () => {
    mockFrom.mockImplementation((t: string) => consulta(
      t === 'clientes_unificacoes' ? [{ id: 'u1', feito_em: '2026-12-30T12:00:00Z', feito_por: 'p1', cliente_fica: FICA, cliente_sai: SAI, movidos: { 'processos.cliente_id': ['a', 'b'] }, desfeito_em: null }]
        : t === 'clientes' ? [{ id: FICA, nome: 'CDF LTDA' }, { id: SAI, nome: 'CDF' }]
          : [{ id: 'p1', nome: 'Valéria' }]))
    const corpo = await (await get('')).json()
    expect(corpo.historico[0]).toMatchObject({ id: 'u1', fica: 'CDF LTDA', sai: 'CDF', por: 'Valéria', movidos: { processos: 2 }, desfeito_em: null })
  })
})
