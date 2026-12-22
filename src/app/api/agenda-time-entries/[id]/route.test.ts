import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest, NextResponse } from 'next/server'

const { mockApiGuard, mockCreateClient, mockCreateServiceClient } = vi.hoisted(() => ({
  mockApiGuard: vi.fn(),
  mockCreateClient: vi.fn(),
  mockCreateServiceClient: vi.fn(),
}))

vi.mock('@/lib/auth/api-guard', () => ({ apiGuard: mockApiGuard }))
vi.mock('@/lib/supabase/server', () => ({ createClient: mockCreateClient }))
vi.mock('@/lib/supabase/service', () => ({ createServiceClient: mockCreateServiceClient }))

import { DELETE, PUT } from './route'
import { dbMemoria } from '@/lib/agenda/testing/db-memoria'

function request(body: unknown) {
  return new Request('http://localhost/api/agenda-time-entries/11111111-1111-1111-1111-111111111111', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
}

beforeEach(() => {
  mockApiGuard.mockReset()
  mockCreateClient.mockReset()
})

describe('PUT /api/agenda-time-entries/:id', () => {
  it('bloqueia usuario sem permissao', async () => {
    mockApiGuard.mockResolvedValue(NextResponse.json({ error: 'Sem permissão' }, { status: 403 }))

    const res = await PUT(request({ descricao_atividade: 'Novo texto' }), { params: Promise.resolve({ id: '11111111-1111-1111-1111-111111111111' }) })

    expect(res.status).toBe(403)
    expect(mockCreateClient).not.toHaveBeenCalled()
  })

  it('impede advogado de editar lançamento de outra pessoa', async () => {
    mockApiGuard.mockResolvedValue({ role: 'advogado', userId: 'uid-adv' })
    mockCreateClient.mockResolvedValue({
      from: vi.fn(() => ({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            single: vi.fn().mockResolvedValue({
              data: { id: '11111111-1111-1111-1111-111111111111', criado_por: 'uid-outro' },
              error: null,
            }),
          })),
        })),
      })),
    })

    const res = await PUT(request({ descricao_atividade: 'Novo texto' }), { params: Promise.resolve({ id: '11111111-1111-1111-1111-111111111111' }) })

    expect(res.status).toBe(403)
  })

  it('atualiza o lançamento e retorna os dados salvos', async () => {
    const updateSingle = vi.fn().mockResolvedValue({
      data: {
        id: '11111111-1111-1111-1111-111111111111',
        descricao_atividade: 'Pesquisa jurídica',
      },
      error: null,
    })
    const updateChain = {
      eq: vi.fn(() => updateChain),
      select: vi.fn(() => updateChain),
      single: updateSingle,
    }
    const updateCall = vi.fn(() => updateChain)
    const selectChain = {
      select: vi.fn(() => selectChain),
      eq: vi.fn(() => selectChain),
      single: vi.fn().mockResolvedValue({
        data: {
          id: '11111111-1111-1111-1111-111111111111',
          agenda_item_id: '11111111-1111-1111-1111-111111111111',
          cliente_id: null,
          processo_id: null,
          inicio_em: '2026-05-28T09:00:00.000Z',
          fim_em: '2026-05-28T10:00:00.000Z',
          duracao_calculada_minutos: 60,
          duracao_manual_minutos: null,
          usa_duracao_manual: false,
          descricao_atividade: 'Pesquisa',
          observacoes: null,
          cobravel: true,
          valor_hora: 200,
          valor_total: 200,
          status_cobranca: 'pendente',
          criado_por: 'uid-socio',
          created_at: '2026-05-28T10:00:00.000Z',
          updated_at: '2026-05-28T10:00:00.000Z',
        },
        error: null,
      }),
    }

    mockApiGuard.mockResolvedValue({ role: 'socio', userId: 'uid-socio' })
    mockCreateClient.mockResolvedValue({
      from: vi.fn((table: string) => {
        if (table !== 'agenda_time_entries') return selectChain
        return {
          select: vi.fn(() => selectChain),
          update: updateCall,
          delete: vi.fn(),
        }
      }),
    })

    const res = await PUT(request({
      descricao_atividade: 'Pesquisa jurídica',
      valor_hora: 200,
    }), { params: Promise.resolve({ id: '11111111-1111-1111-1111-111111111111' }) })
    const body = await res.json()

    expect(res.status).toBe(200)
    expect(body.descricao_atividade).toBe('Pesquisa jurídica')
    expect(updateCall).toHaveBeenCalledWith(expect.objectContaining({
      descricao_atividade: 'Pesquisa jurídica',
      valor_hora: 200,
    }))
  })
})

describe('DELETE /api/agenda-time-entries/:id', () => {
  const ID = '11111111-1111-1111-1111-111111111111'
  const params = { params: Promise.resolve({ id: ID }) }
  const pedido = () => new NextRequest(`http://localhost/api/agenda-time-entries/${ID}`, { method: 'DELETE' })
  const hora = { id: ID, agenda_item_id: 'item-1', criado_por: 'outra-pessoa', status_cobranca: 'pendente', descricao_atividade: 'Petição' }

  function preparar(tabelas: Record<string, Record<string, unknown>[]>, falhas = {}) {
    const banco = dbMemoria(tabelas, falhas)
    mockCreateClient.mockResolvedValue(banco.db)
    mockCreateServiceClient.mockReturnValue(banco.db)
    return banco.tabelas
  }
  const logar = (role: string) => mockApiGuard.mockResolvedValue({ role, userId: 'eu' })

  it.each(['advogado', 'estagiario', 'administrativo', 'gerente', 'socio'])('%s apaga hora lançada errada, mesmo de outra pessoa, e a cópia fica guardada', async role => {
    logar(role)
    const t = preparar({ agenda_time_entries: [hora], agenda_items: [{ id: 'item-1', titulo: 'Petição' }] })
    const res = await DELETE(pedido(), params)
    expect(res.status).toBe(204)
    expect(t.agenda_time_entries).toHaveLength(0)
    expect(t.agenda_items).toHaveLength(1) // só a hora sai; a tarefa e o andamento continuam
    expect(t.agenda_exclusoes_log).toEqual([expect.objectContaining({ agenda_item_id: 'item-1', excluido_por: 'eu', horas: [expect.objectContaining({ id: ID })] })])
  })

  it('hora de consultoria (sem tarefa na agenda) também é apagada', async () => {
    logar('advogado')
    const t = preparar({ agenda_time_entries: [{ ...hora, agenda_item_id: null }] })
    expect((await DELETE(pedido(), params)).status).toBe(204)
    expect(t.agenda_time_entries).toHaveLength(0)
  })

  it('hora já faturada: só o sócio apaga', async () => {
    logar('advogado')
    const t = preparar({ agenda_time_entries: [{ ...hora, status_cobranca: 'faturado' }] })
    expect((await DELETE(pedido(), params)).status).toBe(409)
    expect(t.agenda_time_entries).toHaveLength(1)
    logar('socio')
    expect((await DELETE(pedido(), params)).status).toBe(204)
  })

  it('não apaga nada se não der para guardar a cópia', async () => {
    logar('advogado')
    const t = preparar({ agenda_time_entries: [hora] }, { agenda_exclusoes_log: 'insert' })
    expect((await DELETE(pedido(), params)).status).toBe(500)
    expect(t.agenda_time_entries).toHaveLength(1)
  })

  it('lançamento que já não existe devolve 404', async () => {
    logar('advogado')
    preparar({ agenda_time_entries: [] })
    expect((await DELETE(pedido(), params)).status).toBe(404)
  })
})
