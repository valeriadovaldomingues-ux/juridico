import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const guard = vi.fn()
let linhas: unknown[] = []
let equipe: unknown[] = []
const selecionados: string[] = []

vi.mock('@/lib/auth/api-guard', () => ({ apiGuard: (...a: unknown[]) => guard(...a) }))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    from: () => {
      const q: Record<string, unknown> = {}
      q.select = (campos: string) => { selecionados.push(campos); return q }
      q.eq = () => q
      q.order = () => q
      q.then = (ok: (v: unknown) => unknown) => ok({ data: linhas, error: null })
      return q
    },
    // perfis_equipe é a função do banco que devolve os nomes da equipe para qualquer pessoa da equipe
    rpc: async (nome: string) => (nome === 'perfis_equipe' ? { data: equipe, error: null } : { data: null, error: null }),
  }),
}))

import { GET } from './route'

const TUANE = '80be07bd-e23a-4ece-aa02-a7cde54bf6c7'
const DEBORA = 'dd154172-ebb2-498a-af49-c56ada33792a'
const chamar = () => GET(new NextRequest('http://x/api/kanban-tasks/t1/historico'), { params: Promise.resolve({ id: 't1' }) })

beforeEach(() => {
  guard.mockReset()
  guard.mockResolvedValue({ role: 'advogado', userId: DEBORA })
  selecionados.length = 0
  equipe = [
    { id: TUANE, nome: 'Tuane Miranda', cor_kanban: '#145A5B', role: 'advogado' },
    { id: DEBORA, nome: 'Débora Brito', cor_kanban: '#B8860B', role: 'advogado' },
  ]
  linhas = [
    { id: 'h1', task_id: 't1', usuario_id: TUANE, acao: 'responsavel', de_responsavel_id: null, para_responsavel_id: DEBORA, created_at: '2026-12-15T18:25:53Z' },
    { id: 'h0', task_id: 't1', usuario_id: null, acao: 'criacao', de_responsavel_id: null, para_responsavel_id: null, created_at: '2026-12-15T16:58:28Z' },
  ]
})

describe('GET /api/kanban-tasks/:id/historico', () => {
  it('mostra o nome de quem mexeu no cartão, mesmo para quem não pode ler o perfil dos colegas', async () => {
    const dados = await (await chamar()).json()
    expect(dados[0].usuario).toMatchObject({ id: TUANE, nome: 'Tuane Miranda' })
    expect(dados[0].para_responsavel).toMatchObject({ id: DEBORA, nome: 'Débora Brito' })
    expect(dados[0].de_responsavel).toBeNull()
  })

  it('movimento sem autor continua sem autor (a tela escreve "Sistema" só nesse caso)', async () => {
    const dados = await (await chamar()).json()
    expect(dados[1].usuario).toBeNull()
  })

  it('não depende da leitura direta da tabela de perfis (que só sócio e gerente podem fazer)', async () => {
    await chamar()
    expect(selecionados.join(' ')).not.toMatch(/profiles/)
  })
})
