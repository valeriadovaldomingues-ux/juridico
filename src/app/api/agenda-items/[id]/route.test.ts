import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest, NextResponse } from 'next/server'
import { dbMemoria } from '@/lib/agenda/testing/db-memoria'

const { mockApiGuard, mockCreateClient, mockService } = vi.hoisted(() => ({
  mockApiGuard: vi.fn(),
  mockCreateClient: vi.fn(),
  mockService: vi.fn(),
}))

vi.mock('@/lib/auth/api-guard', () => ({ apiGuard: mockApiGuard }))
vi.mock('@/lib/supabase/server', () => ({ createClient: mockCreateClient }))
vi.mock('@/lib/supabase/service', () => ({ createServiceClient: mockService }))
vi.mock('@/lib/google/agenda-disparo', () => ({ sincronizarGoogleEmSegundoPlano: vi.fn() }))

import { DELETE } from './route'

const params = { params: Promise.resolve({ id: 'item-1' }) }
const pedido = () => new NextRequest('http://localhost/api/agenda-items/item-1', { method: 'DELETE' })
const andamento = { id: 'and-1', processo_id: 'p1', titulo: 'Petição', tipo: 'peticao' }

function preparar(tabelas: Parameters<typeof dbMemoria>[0], falhas?: Parameters<typeof dbMemoria>[1]) {
  const banco = dbMemoria(tabelas, falhas)
  mockCreateClient.mockResolvedValue(banco.db)
  mockService.mockReturnValue(banco.db)
  return banco.tabelas
}

beforeEach(() => {
  mockApiGuard.mockReset()
  mockCreateClient.mockReset()
  mockService.mockReset()
  mockApiGuard.mockResolvedValue({ role: 'advogado', userId: 'u-adv' })
})

describe('DELETE /api/agenda-items/:id', () => {
  it('libera a exclusão para toda a equipe, nunca para o cliente do portal', async () => {
    preparar({ agenda_items: [{ id: 'item-1', andamento_id: null }] })
    await DELETE(pedido(), params)
    const papeis = mockApiGuard.mock.calls[0][0]
    expect(papeis).toEqual(expect.arrayContaining(['estagiario', 'comercial', 'administrativo', 'advogado', 'gerente', 'socio']))
    expect(papeis).not.toContain('cliente')
  })

  it('bloqueia quem não passa no apiGuard', async () => {
    mockApiGuard.mockResolvedValue(NextResponse.json({ error: 'Sem permissão' }, { status: 403 }))
    expect((await DELETE(pedido(), params)).status).toBe(403)
    expect(mockCreateClient).not.toHaveBeenCalled()
  })

  it('apaga só o item pedido quando não há andamento ligado', async () => {
    const t = preparar({ agenda_items: [{ id: 'item-1', andamento_id: null }, { id: 'item-2', andamento_id: null }], processo_andamentos: [andamento] })
    expect((await DELETE(pedido(), params)).status).toBe(204)
    expect(t.agenda_items.map(i => i.id)).toEqual(['item-2'])
    expect(t.processo_andamentos).toHaveLength(1)
  })

  it('apaga junto o andamento do lançamento (para sair do relatório) e guarda no histórico', async () => {
    const t = preparar({ agenda_items: [{ id: 'item-1', andamento_id: 'and-1' }], processo_andamentos: [andamento] })
    expect((await DELETE(pedido(), params)).status).toBe(204)
    expect(t.agenda_items).toHaveLength(0)
    expect(t.processo_andamentos).toHaveLength(0)
    expect(t.processo_andamentos_historico[0]).toMatchObject({ andamento_id: 'and-1', processo_id: 'p1', acao: 'exclusao', feito_por: 'u-adv', antes: { titulo: 'Petição' } })
  })

  it('mantém o andamento se outro item da agenda ainda usa', async () => {
    const t = preparar({ agenda_items: [{ id: 'item-1', andamento_id: 'and-1' }, { id: 'item-2', andamento_id: 'and-1' }], processo_andamentos: [andamento] })
    await DELETE(pedido(), params)
    expect(t.processo_andamentos).toHaveLength(1)
  })

  it('andamento com ata de audiência: quem não é sócio não apaga nada', async () => {
    const tabelas = () => ({ agenda_items: [{ id: 'item-1', andamento_id: 'and-1' }], processo_andamentos: [andamento], atas_audiencia: [{ id: 'ata-1', andamento_id: 'and-1' }] })
    const comum = preparar(tabelas())
    const res = await DELETE(pedido(), params)
    expect(res.status).toBe(403)
    expect((await res.json()).error).toContain('sócio')
    expect(comum.agenda_items).toHaveLength(1)
    expect(comum.processo_andamentos).toHaveLength(1)
    mockApiGuard.mockResolvedValue({ role: 'socio', userId: 'u-socio' })
    const socio = preparar(tabelas())
    expect((await DELETE(pedido(), params)).status).toBe(204)
    expect(socio.processo_andamentos).toHaveLength(0)
  })

  it.each(['administrativo', 'comercial'])('%s não apaga, pela agenda, andamento que não pode apagar no processo', async role => {
    mockApiGuard.mockResolvedValue({ role, userId: 'u' })
    const t = preparar({ agenda_items: [{ id: 'item-1', andamento_id: 'and-1' }], processo_andamentos: [andamento] })
    expect((await DELETE(pedido(), params)).status).toBe(403)
    expect(t.agenda_items).toHaveLength(1)
    expect(t.processo_andamentos).toHaveLength(1)
  })

  it('se o banco barrar a exclusão do item em silêncio, o andamento fica e o histórico é desfeito', async () => {
    const t = preparar({ agenda_items: [{ id: 'item-1', andamento_id: 'and-1' }], processo_andamentos: [andamento] }, { agenda_items: 'sem-efeito' })
    expect((await DELETE(pedido(), params)).status).toBe(403)
    expect(t.processo_andamentos).toHaveLength(1)
    expect(t.processo_andamentos_historico).toHaveLength(0)
  })

  it('se não der para consultar a ata, não apaga nada', async () => {
    const t = preparar({ agenda_items: [{ id: 'item-1', andamento_id: 'and-1' }], processo_andamentos: [andamento] }, { atas_audiencia: 'select' })
    expect((await DELETE(pedido(), params)).status).toBe(500)
    expect(t.agenda_items).toHaveLength(1)
    expect(t.processo_andamentos).toHaveLength(1)
  })

  it('se não der para guardar o histórico, não apaga nada', async () => {
    const t = preparar({ agenda_items: [{ id: 'item-1', andamento_id: 'and-1' }], processo_andamentos: [andamento] }, { processo_andamentos_historico: 'insert' })
    expect((await DELETE(pedido(), params)).status).toBe(500)
    expect(t.agenda_items).toHaveLength(1)
    expect(t.processo_andamentos).toHaveLength(1)
  })

  it('item que já não existe responde 404', async () => {
    preparar({ agenda_items: [] })
    expect((await DELETE(pedido(), params)).status).toBe(404)
  })

  it('propaga erro do banco', async () => {
    preparar({ agenda_items: [{ id: 'item-1', andamento_id: null }] }, { agenda_items: 'delete' })
    const res = await DELETE(pedido(), params)
    expect(res.status).toBe(500)
    expect((await res.json()).error).toBe('falha em agenda_items')
  })
})
