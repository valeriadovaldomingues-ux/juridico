import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextResponse } from 'next/server'

const guard = vi.fn()
const rpc = vi.fn()
const tabelas: Record<string, unknown[]> = {}

vi.mock('@/lib/auth/api-guard', () => ({ apiGuard: (...a: unknown[]) => guard(...a) }))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    rpc,
    from: (tabela: string) => {
      const q: Record<string, unknown> = {}
      q.select = () => q
      q.order = () => q
      q.in = () => q
      q.range = async () => ({ data: tabelas[tabela] ?? [], error: null })
      return q
    },
  }),
}))

import { POST } from './route'

const linha = (extra: Record<string, unknown> = {}) => ({
  arquivo: '(15)', linha: 2, id: '1001', cliente: 'C', processo: '5000001-11.2024.8.13.0024', responsavel: 'FULANO',
  tipo: 'Andamento do Tribunal', status: 'LIDO', descricao: 'Texto novo.', data: '2026-03-10', leitura: '2026-03-11', ...extra,
})
const pedido = (body: unknown) => new Request('http://x/api', { method: 'POST', body: JSON.stringify(body) }) as never

beforeEach(() => {
  guard.mockReset()
  rpc.mockReset()
  guard.mockResolvedValue({ role: 'socio', userId: 'u1' })
  rpc.mockResolvedValue({ data: { inseridos: 1, revisao: 0 }, error: null })
  tabelas.processos = [{ id: 'p1', numero_processo: '5000001-11.2024.8.13.0024' }]
  tabelas.processo_andamentos = []
})

describe('POST /api/importar/andamentos-easyjur', () => {
  it('só sócio: quem não é sócio recebe 403 e nada é lido nem gravado', async () => {
    guard.mockResolvedValue(NextResponse.json({ error: 'Sem permissão' }, { status: 403 }))
    const res = await POST(pedido({ linhas: [linha()], simular: false, lote: 'easyjur-2026-12-09' }))
    expect(res.status).toBe(403)
    expect(guard).toHaveBeenCalledWith(['socio'])
    expect(rpc).not.toHaveBeenCalled()
  })

  it('simulação classifica e NUNCA grava', async () => {
    const res = await POST(pedido({ linhas: [linha()], simular: true, lote: '' }))
    const dados = await res.json()
    expect(res.status).toBe(200)
    expect(dados.resumo.novo).toBe(1)
    expect(rpc).not.toHaveBeenCalled()
  })

  it('sem "simular: false" explícito, também só simula', async () => {
    await POST(pedido({ linhas: [linha()], lote: 'easyjur-2026-12-09' }))
    expect(rpc).not.toHaveBeenCalled()
  })

  it('gravar envia só os novos e a fila de revisão, com o lote', async () => {
    const res = await POST(pedido({
      linhas: [linha(), linha({ id: '1002', processo: '9999999-99.2024.8.13.0001' })],
      simular: false,
      lote: 'easyjur-2026-12-09-1530',
    }))
    expect(res.status).toBe(200)
    const [nome, args] = rpc.mock.calls[0]
    expect(nome).toBe('importar_andamentos_easyjur')
    expect(args.p_lote).toBe('easyjur-2026-12-09-1530')
    expect(args.p_novos).toHaveLength(1)
    expect(args.p_novos[0]).toMatchObject({ processo_id: 'p1', easyjur_id: '1001', descricao: 'Texto novo.', status_leitura: 'LIDO' })
    expect(args.p_revisao).toHaveLength(1)
    expect(args.p_revisao[0]).toMatchObject({ easyjur_id: '1002', categoria: 'sem_vinculo' })
  })

  it('duplicada confirmada não é enviada para gravação', async () => {
    tabelas.processo_andamentos = [{ id: 'a1', processo_id: 'p1', data_andamento: '2026-03-10T00:00:00+00:00', titulo: 'Andamento do Tribunal', descricao: 'Texto novo.', easyjur_id: null }]
    await POST(pedido({ linhas: [linha()], simular: false, lote: 'easyjur-2026-12-09' }))
    const args = rpc.mock.calls[0][1]
    expect(args.p_novos).toHaveLength(0)
  })

  it('recusa lote com formato inválido e pedido sem linhas', async () => {
    expect((await POST(pedido({ linhas: [linha()], simular: false, lote: "x'; drop table" }))).status).toBe(400)
    expect((await POST(pedido({ linhas: [], simular: true }))).status).toBe(400)
    expect(rpc).not.toHaveBeenCalled()
  })
})
