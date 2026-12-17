import { describe, expect, it } from 'vitest'
import { FERRAMENTAS_ESCRITA } from './ferramentas-escrita'

const ID = '44444444-4444-4444-4444-444444444444'
const atualizar = FERRAMENTAS_ESCRITA.find(f => f.name === 'atualizar_processo')!
const ctx = (db: unknown) => ({ db, userId: 'u1', nome: 'Tuane', role: 'advogado' }) as never

function dbFalso(atualStatus = 'ativo') {
  const updates: unknown[] = []
  const db = {
    from: () => {
      const c: Record<string, unknown> = {}
      for (const m of ['eq', 'select']) c[m] = () => c
      c.maybeSingle = async () => ({ data: { id: ID, status: atualStatus, data_substabelecimento: null }, error: null })
      c.update = (v: unknown) => { updates.push(v); return { eq: async () => ({ error: null }) } }
      return c
    },
  }
  return { db, updates }
}

describe('atualizar_processo: status substabelecido', () => {
  it('aceita o status, mas exige a data em que o processo foi passado ao outro advogado', async () => {
    const { db, updates } = dbFalso()
    await expect(atualizar.executar({ id: ID, status: 'substabelecido', confirmar: true }, ctx(db))).rejects.toThrow(/data em que o processo foi passado/i)
    expect(updates).toHaveLength(0)
  })
  it('recusa data no futuro', async () => {
    const { db } = dbFalso()
    await expect(atualizar.executar({ id: ID, status: 'substabelecido', data_substabelecimento: '2999-01-01', confirmar: true }, ctx(db))).rejects.toThrow(/futuro/i)
  })
  it('grava status e data juntos', async () => {
    const { db, updates } = dbFalso()
    await atualizar.executar({ id: ID, status: 'substabelecido', data_substabelecimento: '2026-11-03', confirmar: true }, ctx(db))
    expect(updates).toEqual([{ status: 'substabelecido', data_substabelecimento: '2026-11-03' }])
  })
  it('ao tirar o processo do status, a data é apagada', async () => {
    const { db, updates } = dbFalso('substabelecido')
    await atualizar.executar({ id: ID, status: 'ativo', confirmar: true }, ctx(db))
    expect(updates).toEqual([{ status: 'ativo', data_substabelecimento: null }])
  })
  it('só a data, sem o processo estar substabelecido, é recusada', async () => {
    const { db } = dbFalso('ativo')
    await expect(atualizar.executar({ id: ID, data_substabelecimento: '2026-11-03', confirmar: true }, ctx(db))).rejects.toThrow(/não está substabelecido/i)
  })
})
