import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const guard = vi.fn()
const tabelas: Record<string, unknown[]> = {}
const filtros: Array<{ tabela: string; passo: string; args: unknown[] }> = []

vi.mock('@/lib/auth/api-guard', () => ({ apiGuard: (...a: unknown[]) => guard(...a) }))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    from: (tabela: string) => {
      const dados = () => (tabelas[tabela] ?? [])
      const q: Record<string, unknown> = {}
      for (const passo of ['select', 'eq', 'neq', 'in', 'gte', 'lte', 'or', 'order', 'limit']) {
        q[passo] = (...args: unknown[]) => { filtros.push({ tabela, passo, args }); return q }
      }
      q.single = async () => ({ data: dados()[0] ?? null, error: null })
      q.then = (ok: (v: unknown) => unknown) => ok({ data: dados(), error: null, count: dados().length })
      return q
    },
  }),
}))

import { GET } from './route'

const pedido = (query = '') => new NextRequest(`http://x/api/relatorios/cliente?cliente_id=c1${query}`)

beforeEach(() => {
  guard.mockReset()
  filtros.length = 0
  for (const k of Object.keys(tabelas)) delete tabelas[k]
  guard.mockResolvedValue({ role: 'socio', userId: 'u1' })
  tabelas.clientes = [{ id: 'c1', nome: 'JEPEÇAS LTDA.' }]
  tabelas.processos = []
})

describe('GET /api/relatorios/cliente: consultorias', () => {
  it('traz as consultorias do cliente mesmo sem nenhum processo', async () => {
    tabelas.agenda_items = [
      { id: 'a1', titulo: 'Consultoria trabalhista — Acordos coletivos', tipo: 'consultoria', status: 'concluido', data_inicio: '2026-12-08', descricao: 'Análise e revisão de três minutas.', responsavel: 'Débora Brito', processo_id: null },
    ]
    const res = await GET(pedido())
    const dados = await res.json()
    expect(res.status).toBe(200)
    expect(dados.consultorias).toHaveLength(1)
    expect(dados.consultorias[0]).toMatchObject({ id: 'a1', tipo: 'consultoria', data_inicio: '2026-12-08' })
  })

  it('a busca é só de tipo consultoria e só do cliente pedido', async () => {
    tabelas.agenda_items = []
    await GET(pedido())
    const doAgenda = filtros.filter(f => f.tabela === 'agenda_items')
    expect(doAgenda.some(f => f.passo === 'eq' && f.args[0] === 'tipo' && f.args[1] === 'consultoria')).toBe(true)
    expect(doAgenda.some(f => f.passo === 'eq' && f.args[0] === 'cliente_id' && f.args[1] === 'c1')).toBe(true)
  })

  it('respeita o período escolhido no relatório', async () => {
    tabelas.agenda_items = []
    await GET(pedido('&periodo=ano'))
    const corte = filtros.find(f => f.tabela === 'agenda_items' && f.passo === 'gte' && f.args[0] === 'data_inicio')
    expect(corte?.args[1]).toMatch(/^\d{4}-01-01$/)
  })

  it('consultoria não conta como prazo vencido nem próximo', async () => {
    tabelas.agenda_items = [{ id: 'a1', titulo: 'Consultoria', tipo: 'consultoria', status: 'pendente', data_inicio: '2020-01-01', processo_id: null }]
    const dados = await (await GET(pedido())).json()
    expect(dados.resumo.prazos_vencidos).toBe(0)
  })
})
