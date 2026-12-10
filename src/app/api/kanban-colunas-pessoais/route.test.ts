import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest, NextResponse } from 'next/server'

const guard = vi.fn()
// "Banco": linhas (usuario_id, status, nome)
let linhas: Array<{ usuario_id: string; status: string; nome: string }> = []

vi.mock('@/lib/auth/api-guard', () => ({ apiGuard: (...a: unknown[]) => guard(...a) }))
vi.mock('@/lib/supabase/service', () => ({
  createServiceClient: () => ({
    from: (tabela: string) => {
      if (tabela !== 'kanban_colunas_pessoais') throw new Error('tabela inesperada ' + tabela)
      return {
        select: () => ({ eq: async (_c: string, usuario: string) => ({ data: linhas.filter(l => l.usuario_id === usuario), error: null }) }),
        upsert: async ({ usuario_id, status, nome }: { usuario_id: string; status: string; nome: string }) => {
          const linha = { usuario_id, status, nome }
          linhas = linhas.filter(l => !(l.usuario_id === linha.usuario_id && l.status === linha.status))
          linhas.push(linha)
          return { error: null }
        },
        delete: () => ({ eq: (_c: string, usuario: string) => ({ eq: async (_c2: string, status: string) => {
          linhas = linhas.filter(l => !(l.usuario_id === usuario && l.status === status))
          return { error: null }
        } }) }),
      }
    },
  }),
}))

import { GET, PUT } from './route'

const put = (body: unknown) => new NextRequest('http://x/api/kanban-colunas-pessoais', { method: 'PUT', body: JSON.stringify(body) })

beforeEach(() => {
  guard.mockReset()
  guard.mockResolvedValue({ role: 'estagiario', userId: 'beatriz' })
  linhas = []
})

describe('/api/kanban-colunas-pessoais', () => {
  it('sem login, nada é lido nem gravado', async () => {
    guard.mockResolvedValue(NextResponse.json({ error: 'Não autorizado' }, { status: 401 }))
    expect((await GET()).status).toBe(401)
    expect((await PUT(put({ status: 'fazendo', nome: 'X' }))).status).toBe(401)
    expect(linhas).toHaveLength(0)
  })

  it('qualquer perfil da equipe pode usar (não só sócio)', async () => {
    await GET()
    expect(guard).toHaveBeenCalledWith(expect.arrayContaining(['estagiario', 'comercial', 'administrativo', 'advogado', 'gerente', 'socio']))
  })

  it('devolve só os nomes de quem está logado', async () => {
    linhas = [
      { usuario_id: 'beatriz', status: 'fazendo', nome: 'Em andamento' },
      { usuario_id: 'outra',   status: 'a_fazer', nome: 'Da outra' },
    ]
    const dados = await (await GET()).json()
    expect(dados.nomes).toEqual({ fazendo: 'Em andamento' })
  })

  it('grava o nome na coluna da própria pessoa, mesmo que o pedido traga outro usuário', async () => {
    const res = await PUT(put({ status: 'fazendo', nome: '  Em   andamento ', usuario_id: 'outra' }))
    expect(res.status).toBe(200)
    expect(linhas).toEqual([{ usuario_id: 'beatriz', status: 'fazendo', nome: 'Em andamento' }])
    expect((await res.json()).nome).toBe('Em andamento')
  })

  it('trocar o nome de novo substitui o anterior', async () => {
    await PUT(put({ status: 'fazendo', nome: 'Um' }))
    await PUT(put({ status: 'fazendo', nome: 'Dois' }))
    expect(linhas.map(l => l.nome)).toEqual(['Dois'])
  })

  it('nome vazio volta ao original: apaga só a linha dessa pessoa nessa coluna', async () => {
    linhas = [
      { usuario_id: 'beatriz', status: 'fazendo', nome: 'Um' },
      { usuario_id: 'beatriz', status: 'a_fazer', nome: 'Dois' },
      { usuario_id: 'outra',   status: 'fazendo', nome: 'Da outra' },
    ]
    const res = await PUT(put({ status: 'fazendo', nome: '   ' }))
    expect(res.status).toBe(200)
    expect(linhas.map(l => `${l.usuario_id}:${l.status}`).sort()).toEqual(['beatriz:a_fazer', 'outra:fazendo'])
    expect((await res.json()).nome).toBeNull()
  })

  it('coluna que não existe é recusada', async () => {
    const res = await PUT(put({ status: 'arquivado', nome: 'X' }))
    expect(res.status).toBe(400)
    expect(linhas).toHaveLength(0)
  })

  it('corpo que não é JSON é recusado', async () => {
    const res = await PUT(new NextRequest('http://x/api/kanban-colunas-pessoais', { method: 'PUT', body: 'isto não é json' }))
    expect(res.status).toBe(400)
  })
})
