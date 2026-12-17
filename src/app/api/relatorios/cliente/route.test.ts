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

describe('GET /api/relatorios/cliente: atividades (consultoria, reunião, atendimento…)', () => {
  it('traz as consultorias do cliente mesmo sem nenhum processo', async () => {
    tabelas.agenda_items = [
      { id: 'a1', titulo: 'Consultoria trabalhista — Acordos coletivos', tipo: 'consultoria', status: 'concluido', data_inicio: '2026-12-08', descricao: 'Análise e revisão de três minutas.', responsavel: 'Débora Brito', processo_id: null },
    ]
    const res = await GET(pedido())
    const dados = await res.json()
    expect(res.status).toBe(200)
    expect(dados.atividades).toHaveLength(1)
    expect(dados.atividades[0]).toMatchObject({ id: 'a1', tipo: 'consultoria', data_inicio: '2026-12-08' })
  })

  it('busca os tipos de trabalho do cliente: consultoria, reunião, atendimento, ligação…', async () => {
    tabelas.agenda_items = []
    await GET(pedido())
    const porTipo = filtros.find(f => f.tabela === 'agenda_items' && f.passo === 'in' && f.args[0] === 'tipo')
    const tipos = (porTipo?.args[1] ?? []) as string[]
    for (const t of ['consultoria', 'reuniao', 'atendimento', 'ligacao', 'diligencia', 'auditoria']) expect(tipos).toContain(t)
  })

  it('não repete prazo e audiência (já têm seção própria) nem traz compromisso particular ou privado', async () => {
    tabelas.agenda_items = []
    await GET(pedido())
    const porTipo = filtros.find(f => f.tabela === 'agenda_items' && f.passo === 'in' && f.args[0] === 'tipo')
    const tipos = (porTipo?.args[1] ?? []) as string[]
    for (const t of ['prazo', 'prazo_processual', 'audiencia', 'compromisso_particular', 'compromisso_privado', 'tarefa']) expect(tipos).not.toContain(t)
  })

  it('só do cliente pedido (direto ou pelos processos dele)', async () => {
    tabelas.agenda_items = []
    await GET(pedido())
    const ou = filtros.find(f => f.tabela === 'agenda_items' && f.passo === 'or')
    expect(String(ou?.args[0])).toContain('cliente_id.eq.c1')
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

describe('GET /api/relatorios/cliente: horas', () => {
  const entrada = (extra: Record<string, unknown> = {}) => ({
    id: 'h1', agenda_item_id: 'a1', processo_id: null, inicio_em: '2026-12-08T15:00:00+00:00',
    descricao_atividade: 'Revisão das minutas', usa_duracao_manual: true, duracao_manual_minutos: 90, duracao_calculada_minutos: null, cobravel: true, ...extra,
  })

  it('lista as horas do cliente (com ou sem processo) e soma o total em minutos', async () => {
    tabelas.agenda_items = [{ id: 'a1', titulo: 'Consultoria', tipo: 'consultoria', status: 'concluido', data_inicio: '2026-12-08', processo_id: null }]
    tabelas.agenda_time_entries = [entrada(), entrada({ id: 'h2', agenda_item_id: 'a9', usa_duracao_manual: false, duracao_manual_minutos: null, duracao_calculada_minutos: 30 })]
    const dados = await (await GET(pedido())).json()
    expect(dados.horas.total_minutos).toBe(120)
    expect(dados.horas.itens).toHaveLength(2)
    expect(dados.horas.itens[0]).toMatchObject({ id: 'h1', minutos: 90, descricao: 'Revisão das minutas' })
    const doCliente = filtros.find(f => f.tabela === 'agenda_time_entries' && f.passo === 'eq' && f.args[0] === 'cliente_id')
    expect(doCliente?.args[1]).toBe('c1')
  })

  it('marca a atividade que ainda não tem horas lançadas', async () => {
    tabelas.agenda_items = [
      { id: 'a1', titulo: 'Consultoria A', tipo: 'consultoria', status: 'concluido', data_inicio: '2026-12-08', processo_id: null },
      { id: 'a2', titulo: 'Reunião B', tipo: 'reuniao', status: 'concluido', data_inicio: '2026-12-07', processo_id: null },
    ]
    tabelas.agenda_time_entries = [entrada()]
    const dados = await (await GET(pedido())).json()
    const porId = Object.fromEntries(dados.atividades.map((a: { id: string; sem_horas: boolean }) => [a.id, a.sem_horas]))
    expect(porId).toEqual({ a1: false, a2: true })
  })

  it('não expõe valor em dinheiro das horas', async () => {
    tabelas.agenda_items = []
    tabelas.agenda_time_entries = [{ ...entrada(), valor_hora: 500, valor_total: 750 }]
    const dados = await (await GET(pedido())).json()
    expect(JSON.stringify(dados.horas)).not.toMatch(/valor_hora|valor_total|750/)
  })
})

describe('GET /api/relatorios/cliente: consultorias da área Consultorias', () => {
  const horaDaConsultoria = (extra: Record<string, unknown> = {}) => ({
    id: 'h9', agenda_item_id: null, consultoria_id: 'k1', processo_id: null, inicio_em: '2026-12-08T15:00:00+00:00',
    descricao_atividade: 'Análise do acordo coletivo', usa_duracao_manual: true, duracao_manual_minutos: 60, duracao_calculada_minutos: null, cobravel: true, ...extra,
  })

  it('entram na lista de consultorias do cliente, com quem responde e a situação', async () => {
    tabelas.agenda_items = []
    tabelas.consultorias = [
      { id: 'k1', titulo: 'Acordos coletivos 5x2', status: 'concluida', data_pedido: '2026-12-08', descricao: 'Pedido do cliente', responsavel_id: 'p1' },
      { id: 'k2', titulo: 'Política de benefícios', status: 'em_andamento', data_pedido: '2026-12-09', descricao: null, responsavel_id: null },
    ]
    tabelas.profiles = [{ id: 'p1', nome: 'Débora Brito' }]
    const dados = await (await GET(pedido())).json()
    const k1 = dados.atividades.find((a: { id: string }) => a.id === 'k1')
    const k2 = dados.atividades.find((a: { id: string }) => a.id === 'k2')
    expect(k1).toMatchObject({ tipo: 'consultoria', titulo: 'Acordos coletivos 5x2', status: 'concluido', data_inicio: '2026-12-08', responsavel: 'Débora Brito', processo_id: null })
    expect(k2).toMatchObject({ status: 'pendente', responsavel: null })
    const doCliente = filtros.find(f => f.tabela === 'consultorias' && f.passo === 'eq' && f.args[0] === 'cliente_id')
    expect(doCliente?.args[1]).toBe('c1')
    expect(filtros.some(f => f.tabela === 'consultorias' && f.passo === 'neq' && f.args[0] === 'status' && f.args[1] === 'arquivada')).toBe(true)
  })

  it('a hora lançada na consultoria (sem item da Agenda) entra no total e tira o "sem horas"', async () => {
    tabelas.agenda_items = []
    tabelas.consultorias = [
      { id: 'k1', titulo: 'Com horas', status: 'em_andamento', data_pedido: '2026-12-08', descricao: null, responsavel_id: null },
      { id: 'k2', titulo: 'Sem horas', status: 'em_andamento', data_pedido: '2026-12-09', descricao: null, responsavel_id: null },
    ]
    tabelas.agenda_time_entries = [horaDaConsultoria()]
    const dados = await (await GET(pedido())).json()
    expect(dados.horas.total_minutos).toBe(60)
    expect(dados.horas.itens[0]).toMatchObject({ id: 'h9', agenda_item_id: null, consultoria_id: 'k1', minutos: 60 })
    const porId = Object.fromEntries(dados.atividades.map((a: { id: string; sem_horas: boolean }) => [a.id, a.sem_horas]))
    expect(porId).toEqual({ k1: false, k2: true })
  })
})

describe('GET /api/relatorios/cliente: processos arquivados e baixados', () => {
  const doProcesso = (passo: string, valor?: string) =>
    filtros.filter(f => f.tabela === 'processos' && f.passo === passo && f.args[0] === 'status' && (valor === undefined || f.args[1] === valor))

  it('sem escolher a situação, deixa de fora o arquivado e o baixado (encerrado)', async () => {
    await GET(pedido())
    expect(doProcesso('neq', 'arquivado')).toHaveLength(1)
    expect(doProcesso('neq', 'encerrado')).toHaveLength(1)
  })

  it('sem escolher a situação, também deixa de fora o substabelecido (não acompanhamos mais)', async () => {
    await GET(pedido())
    expect(doProcesso('neq', 'substabelecido')).toHaveLength(1)
  })

  it('se a pessoa escolher a situação de propósito, vale a escolha', async () => {
    await GET(pedido('&status=arquivado'))
    expect(doProcesso('eq', 'arquivado')).toHaveLength(1)
    expect(doProcesso('neq')).toHaveLength(0)
  })
})
