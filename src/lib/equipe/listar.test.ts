import { describe, expect, it } from 'vitest'
import { listarEquipe } from './listar'

describe('listarEquipe', () => {
  it('vem da função perfis_equipe, em ordem alfabética (a tabela profiles esconde os colegas)', async () => {
    const chamadas: string[] = []
    const banco = { rpc: async (nome: string) => { chamadas.push(nome); return { data: [
      { id: '2', nome: 'Tuane', cor_kanban: null, role: 'advogado' },
      { id: '1', nome: 'Ágata', cor_kanban: '#fff', role: 'socio' },
    ], error: null } } }

    const { equipe, error } = await listarEquipe(banco)

    expect(equipe.map(p => p.nome)).toEqual(['Ágata', 'Tuane'])
    expect(chamadas).toEqual(['perfis_equipe'])
    expect(error).toBeNull()
  })

  it('devolve lista vazia e o erro quando a função falha', async () => {
    const falha = { message: 'falhou' }
    expect(await listarEquipe({ rpc: async () => ({ data: null, error: falha }) })).toEqual({ equipe: [], error: falha })
  })
})
