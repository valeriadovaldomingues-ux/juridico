import { describe, expect, it } from 'vitest'
import { FERRAMENTAS_ESCRITA } from './ferramentas-escrita'

const CLIENTE = '33333333-3333-3333-3333-333333333333'
const criar = FERRAMENTAS_ESCRITA.find(f => f.name === 'criar_compromisso')!
const ctx = (db: unknown) => ({ db, userId: 'u1', nome: 'Débora' }) as never

function dbFalso() {
  const inserts: Record<string, unknown>[] = []
  const horas: Record<string, unknown>[] = []
  const db = {
    from: (t: string) => {
      const c: Record<string, unknown> = {}
      for (const m of ['eq', 'limit', 'order', 'select']) c[m] = () => c
      c.maybeSingle = async () => ({ data: t === 'clientes' ? { id: CLIENTE, nome: 'JEPEÇAS LTDA.' } : null, error: null })
      c.insert = (v: Record<string, unknown>) => { (t === 'agenda_time_entries' ? horas : inserts).push(v); return { select: () => ({ single: async () => ({ data: { id: 'novo' }, error: null }) }) } }
      return c
    },
  }
  return { db, inserts, horas }
}

const base = { titulo: 'Acordos coletivos de jornada 5×2', tipo: 'consultoria', data_inicio: '2026-12-08', minutos: 90 }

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

  it('trabalho para cliente sem tempo não é gravado: exige horas', async () => {
    const { db, inserts, horas } = dbFalso()
    const { minutos: _m, ...semTempo } = base
    await expect(criar.executar({ ...semTempo, cliente_id: CLIENTE, confirmar: true }, ctx(db))).rejects.toThrow(/tempo|horas|duração/i)
    expect(inserts).toHaveLength(0)
    expect(horas).toHaveLength(0)
  })

  it('grava a consultoria e as horas juntas, ligadas ao mesmo item da Agenda e ao cliente', async () => {
    const { db, inserts, horas } = dbFalso()
    await criar.executar({ ...base, cliente_id: CLIENTE, confirmar: true }, ctx(db))
    expect(inserts).toHaveLength(1)
    expect(horas).toHaveLength(1)
    expect(horas[0]).toMatchObject({ agenda_item_id: 'novo', cliente_id: CLIENTE, processo_id: null, usa_duracao_manual: true, duracao_manual_minutos: 90 })
  })

  it('a prévia mostra o tempo e não grava nada', async () => {
    const { db, inserts, horas } = dbFalso()
    const r = await criar.executar({ ...base, cliente_id: CLIENTE }, ctx(db)) as { resumo: Record<string, unknown> }
    expect(r.resumo).toMatchObject({ minutos: 90 })
    expect(inserts).toHaveLength(0)
    expect(horas).toHaveLength(0)
  })
})
