import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest, NextResponse } from 'next/server'
import { bancoFalso } from '@/lib/kanban/testing/banco'

const guard = vi.fn()
let banco: ReturnType<typeof bancoFalso>

vi.mock('@/lib/auth/api-guard', () => ({ apiGuard: (...a: unknown[]) => guard(...a) }))
vi.mock('@/lib/supabase/service', () => ({
  createServiceClient: () => ({ from: (t: string) => banco.db.from(t), storage: { from: () => banco.storage } }),
}))

import { GET, POST } from './route'
import { PATCH, DELETE } from './[id]/route'
import { PUT } from '../kanban-tasks/[id]/etiquetas/route'

const C1 = '11111111-1111-4111-8111-111111111111'
const json = (metodo: string, corpo?: unknown) => new NextRequest('http://x/api', { method: metodo, body: corpo === undefined ? undefined : JSON.stringify(corpo) })
const rota = (id: string) => ({ params: Promise.resolve({ id }) })

beforeEach(() => {
  guard.mockReset()
  guard.mockResolvedValue({ role: 'estagiario', userId: 'beatriz' })
  banco = bancoFalso({ profiles: [{ id: 'beatriz', nome: 'Beatriz' }], kanban_tasks: [{ id: C1 }], kanban_etiquetas: [], kanban_cartao_etiquetas: [] })
})

describe('rotas de etiquetas', () => {
  it('sem login nada é lido nem gravado, em nenhuma das rotas', async () => {
    guard.mockResolvedValue(NextResponse.json({ error: 'Não autorizado' }, { status: 401 }))
    const respostas = [
      await GET(),
      await POST(json('POST', { nome: 'X', cor: 'verde' })),
      await PATCH(json('PATCH', { nome: 'X' }), rota(C1)),
      await DELETE(json('DELETE'), rota(C1)),
      await PUT(json('PUT', { etiqueta_ids: [] }), rota(C1)),
    ]
    expect(respostas.map(r => r.status)).toEqual([401, 401, 401, 401, 401])
    expect(banco.tabelas.kanban_etiquetas).toHaveLength(0)
  })

  it('qualquer pessoa da equipe cria e coloca no cartão; a lista e o cartão refletem', async () => {
    const criada = await POST(json('POST', { nome: 'Urgente', cor: 'vermelho' }))
    expect(criada.status).toBe(201)
    const etiqueta = await criada.json()
    expect(etiqueta).toMatchObject({ nome: 'Urgente', cor: 'vermelho', criado_por: 'beatriz' })

    const colocada = await PUT(json('PUT', { etiqueta_ids: [etiqueta.id] }), rota(C1))
    expect((await colocada.json()).etiquetas.map((e: { nome: string }) => e.nome)).toEqual(['Urgente'])

    const lista = await (await GET()).json()
    expect(lista.etiquetas).toHaveLength(1)
    expect(lista.eu).toEqual({ id: 'beatriz', role: 'estagiario' })
  })

  it('erros de pedido viram resposta clara (cor inválida 400, corpo inválido 400, de outro dono 403)', async () => {
    expect((await POST(json('POST', { nome: 'X', cor: 'neon' }))).status).toBe(400)
    expect((await POST(new NextRequest('http://x/api', { method: 'POST', body: 'isto não é json' }))).status).toBe(400)

    const etiqueta = await (await POST(json('POST', { nome: 'Minha', cor: 'verde' }))).json()
    guard.mockResolvedValue({ role: 'advogado', userId: 'outra' })
    expect((await PATCH(json('PATCH', { nome: 'Roubada' }), rota(etiqueta.id))).status).toBe(403)
    expect((await DELETE(json('DELETE'), rota(etiqueta.id))).status).toBe(403)
    expect(banco.tabelas.kanban_etiquetas[0].nome).toBe('Minha')
  })
})
