import { describe, expect, it } from 'vitest'
import { FERRAMENTAS_ESCRITA } from './ferramentas-escrita'

const CLIENTE = '33333333-3333-3333-3333-333333333333'
const criar = FERRAMENTAS_ESCRITA.find(f => f.name === 'criar_compromisso')!
const ctx = (db: unknown) => ({ db, userId: 'u1', nome: 'Débora' }) as never

function dbFalso() {
  const inserts: Record<string, unknown>[] = []
  const db = {
    from: (t: string) => {
      const c: Record<string, unknown> = {}
      for (const m of ['eq', 'limit', 'order', 'select']) c[m] = () => c
      c.maybeSingle = async () => ({ data: t === 'clientes' ? { id: CLIENTE, nome: 'JEPEÇAS LTDA.' } : null, error: null })
      c.insert = (v: Record<string, unknown>) => { inserts.push(v); return { select: () => ({ single: async () => ({ data: { id: 'novo' }, error: null }) }) } }
      return c
    },
  }
  return { db, inserts }
}

const base = { titulo: 'Acordos coletivos de jornada 5×2', tipo: 'consultoria', data_inicio: '2026-12-08' }

describe('criar_compromisso: consultoria (sem processo, direto no cliente)', () => {
  it('grava na Agenda com o cliente, sem processo, em qualquer área', async () => {
    const { db, inserts } = dbFalso()
    await criar.executar({ ...base, cliente_id: CLIENTE, confirmar: true }, ctx(db))
    expect(inserts[0]).toMatchObject({ tipo: 'consultoria', cliente_id: CLIENTE, processo_id: null })
  })

  it('recusa consultoria sem cliente nem processo, mesmo com confirmar', async () => {
    const { db, inserts } = dbFalso()
    await expect(criar.executar({ ...base, confirmar: true }, ctx(db))).rejects.toThrow(/cliente/i)
    expect(inserts).toHaveLength(0)
  })

  it('recusa cliente que não existe', async () => {
    const db = { from: () => { const c: Record<string, unknown> = {}; for (const m of ['eq', 'limit', 'select']) c[m] = () => c; c.maybeSingle = async () => ({ data: null, error: null }); return c } }
    await expect(criar.executar({ ...base, cliente_id: CLIENTE, confirmar: true }, ctx(db))).rejects.toThrow(/Cliente não encontrado/)
  })

  it('sem confirmar só mostra o resumo e não grava', async () => {
    const { db, inserts } = dbFalso()
    await criar.executar({ ...base, cliente_id: CLIENTE }, ctx(db))
    expect(inserts).toHaveLength(0)
  })
})
