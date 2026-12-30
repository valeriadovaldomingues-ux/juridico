import { describe, expect, it } from 'vitest'
import { FERRAMENTAS } from './ferramentas'
import { FERRAMENTAS_ESCRITA } from './ferramentas-escrita'

const PROC = '11111111-1111-1111-1111-111111111111'
const lancar = FERRAMENTAS_ESCRITA.find(f => f.name === 'lancar_horas')!

// Banco de mentira: guarda o que foi inserido e devolve "lançamentos do dia" configuráveis.
function dbFalso(doDia: unknown[] = []) {
  const inserts: [string, unknown][] = []
  const db = {
    rpc: () => ({}),
    from: (t: string) => {
      const c: Record<string, unknown> = {}
      for (const m of ['eq', 'is', 'gte', 'lte', 'ilike', 'limit', 'order', 'range']) c[m] = () => c
      c.select = () => c
      c.maybeSingle = async () => ({ data: t === 'processos' ? { id: PROC, numero_processo: '0001', titulo: 'Proc', cliente_id: 'c1' } : null, error: null })
      c.insert = (v: unknown) => { inserts.push([t, v]); return { select: () => ({ single: async () => ({ data: { id: `novo-${t}` }, error: null }) }) } }
      c.then = (r: (v: unknown) => void) => r({ data: t === 'agenda_time_entries' ? doDia : [], error: null })
      return c
    },
  }
  return { db, inserts }
}

describe('lancar_horas', () => {
  it('sem confirmar só mostra o resumo (nada é gravado)', async () => {
    const { db, inserts } = dbFalso()
    const r = await lancar.executar({ processo_id: PROC, descricao: 'Petição', data: '2026-10-27', horas: 1, minutos: 30 }, { db, userId: 'u1', nome: 'Débora' }) as { confirmacao_necessaria: boolean; resumo: { minutos: number } }
    expect(r.confirmacao_necessaria).toBe(true)
    expect(r.resumo.minutos).toBe(90)
    expect(inserts).toHaveLength(0)
  })
  it('com confirmar grava a tarefa na agenda e o tempo, em nome de quem trabalhou', async () => {
    const { db, inserts } = dbFalso()
    await lancar.executar({ processo_id: PROC, descricao: 'Petição', data: '2026-10-27', minutos: 45, confirmar: true }, { db, userId: 'u1', nome: 'Débora' })
    expect(inserts.map(i => i[0])).toEqual(['agenda_items', 'agenda_time_entries'])
    expect(inserts[1][1]).toMatchObject({ criado_por: 'u1', processo_id: PROC, cliente_id: 'c1', duracao_manual_minutos: 45, usa_duracao_manual: true })
  })
  it('lançamento parecido no mesmo dia bloqueia a gravação até o usuário confirmar que é outro', async () => {
    const parecido = [{ id: 'x', descricao_atividade: 'Petição', usa_duracao_manual: true, duracao_manual_minutos: 45, agenda_item: { responsavel: 'Débora' } }]
    const { db, inserts } = dbFalso(parecido)
    const ctx = { db, userId: 'u1', nome: 'Débora' }
    const bloqueado = await lancar.executar({ processo_id: PROC, descricao: 'Petição', data: '2026-10-27', minutos: 45, confirmar: true }, ctx) as { confirmacao_necessaria?: boolean; aviso?: string }
    expect(bloqueado.confirmacao_necessaria).toBe(true)
    expect(bloqueado.aviso).toMatch(/JÁ EXISTE/)
    expect(inserts).toHaveLength(0)
    await lancar.executar({ processo_id: PROC, descricao: 'Petição', data: '2026-10-27', minutos: 45, confirmar: true, permitir_duplicado: true }, ctx)
    expect(inserts).toHaveLength(2)
  })
  it('recusa tempo inválido', async () => {
    const { db } = dbFalso()
    await expect(lancar.executar({ processo_id: PROC, descricao: 'x', minutos: 0 }, { db, userId: 'u1', nome: 'Débora' })).rejects.toThrow()
  })
})

describe('horas_lancadas', () => {
  it('soma os minutos e filtra por responsável', async () => {
    const linhas = [
      { id: '1', inicio_em: '2026-10-27T15:00:00Z', descricao_atividade: 'A', cobravel: true, usa_duracao_manual: true, duracao_manual_minutos: 60, duracao_calculada_minutos: null, processo: null, cliente: { nome: 'C' }, agenda_item: { responsavel: 'Débora Brito' } },
      { id: '2', inicio_em: '2026-10-27T15:00:00Z', descricao_atividade: 'B', cobravel: true, usa_duracao_manual: true, duracao_manual_minutos: 30, duracao_calculada_minutos: null, processo: null, cliente: { nome: 'C' }, agenda_item: { responsavel: 'Cristiano Pessoa' } },
    ]
    const { db } = dbFalso(linhas)
    const f = FERRAMENTAS.find(x => x.name === 'horas_lancadas')!
    const r = await f.executar({ responsavel: 'débora' }, { db, userId: 'u1', nome: 'Débora' }) as { total_minutos: number; lancamentos: unknown[] }
    expect(r.lancamentos).toHaveLength(1)
    expect(r.total_minutos).toBe(60)
  })

  it('hora lançada direto na consultoria (sem item da Agenda) mostra quem lançou e o nome da consultoria', async () => {
    const linhas = [
      { id: '3', inicio_em: '2026-12-08T15:00:00Z', descricao_atividade: 'Análise', cobravel: true, usa_duracao_manual: true, duracao_manual_minutos: 90, duracao_calculada_minutos: null, processo: null, cliente: { nome: 'JEPEÇAS' }, agenda_item: null, criado_por_profile: { nome: 'Débora Brito' }, consultoria: { titulo: 'Acordos coletivos 5x2' } },
      { id: '4', inicio_em: '2026-12-08T15:00:00Z', descricao_atividade: 'Outra', cobravel: true, usa_duracao_manual: true, duracao_manual_minutos: 30, duracao_calculada_minutos: null, processo: null, cliente: { nome: 'C' }, agenda_item: { responsavel: 'Cristiano Pessoa' }, criado_por_profile: { nome: 'Cristiano Pessoa' }, consultoria: null },
    ]
    const { db } = dbFalso(linhas)
    const f = FERRAMENTAS.find(x => x.name === 'horas_lancadas')!
    const r = await f.executar({ responsavel: 'débora' }, { db, userId: 'u1', nome: 'Débora' }) as { total_minutos: number; lancamentos: Array<{ responsavel: string; consultoria: string | null }> }
    expect(r.total_minutos).toBe(90)
    expect(r.lancamentos[0]).toMatchObject({ responsavel: 'Débora Brito', consultoria: 'Acordos coletivos 5x2' })
  })
})

describe('lancar_horas: consultoria sem processo (só o cliente)', () => {
  const CLI = '44444444-4444-4444-4444-444444444444'
  function dbCliente(doDia: unknown[] = []) {
    const inserts: [string, unknown][] = []
    const db = {
      from: (t: string) => {
        const c: Record<string, unknown> = {}
        for (const m of ['eq', 'is', 'gte', 'lte', 'ilike', 'limit', 'order', 'select']) c[m] = () => c
        c.maybeSingle = async () => ({ data: t === 'clientes' ? { id: CLI, nome: 'GOLD CURSOS' } : null, error: null })
        c.insert = (v: unknown) => { inserts.push([t, v]); return { select: () => ({ single: async () => ({ data: { id: `novo-${t}` }, error: null }) }) } }
        c.then = (r: (v: unknown) => void) => r({ data: t === 'agenda_time_entries' ? doDia : [], error: null })
        return c
      },
    }
    return { db, inserts }
  }
  const ctx = (db: unknown) => ({ db, userId: 'u1', nome: 'Tuane' }) as never

  it('exige processo ou cliente', async () => {
    await expect(lancar.executar({ descricao: 'Consultoria', minutos: 60 }, ctx(dbCliente().db))).rejects.toThrow(/processo.*cliente/i)
  })
  it('sem confirmar mostra o cliente e que não há processo; nada é gravado', async () => {
    const { db, inserts } = dbCliente()
    const r = await lancar.executar({ cliente_id: CLI, descricao: 'Revisão da política de benefícios', data: '2026-11-17', horas: 2 }, ctx(db)) as { confirmacao_necessaria: boolean; resumo: Record<string, unknown> }
    expect(r.confirmacao_necessaria).toBe(true)
    expect(r.resumo).toMatchObject({ cliente: 'GOLD CURSOS', minutos: 120 })
    expect(r.resumo.processo).toBeUndefined()
    expect(inserts).toHaveLength(0)
  })
  it('com confirmar grava tarefa e tempo ligados só ao cliente (processo_id nulo)', async () => {
    const { db, inserts } = dbCliente()
    await lancar.executar({ cliente_id: CLI, descricao: 'Consultoria', data: '2026-11-17', minutos: 90, confirmar: true }, ctx(db))
    expect(inserts.map(i => i[0])).toEqual(['agenda_items', 'agenda_time_entries'])
    expect(inserts[0][1]).toMatchObject({ processo_id: null, cliente_id: CLI, tipo: 'tarefa', status: 'concluido' })
    expect(inserts[1][1]).toMatchObject({ processo_id: null, cliente_id: CLI, duracao_manual_minutos: 90, usa_duracao_manual: true, criado_por: 'u1' })
  })
  it('recusa andamento_id sem processo e cliente inexistente', async () => {
    await expect(lancar.executar({ cliente_id: CLI, descricao: 'x', minutos: 30, andamento_id: PROC }, ctx(dbCliente().db))).rejects.toThrow(/só vale com processo/)
    const vazio = { from: () => { const c: Record<string, unknown> = {}; c.select = () => c; c.eq = () => c; c.is = () => c; c.maybeSingle = async () => ({ data: null, error: null }); return c } }
    await expect(lancar.executar({ cliente_id: CLI, descricao: 'x', minutos: 30 }, ctx(vazio))).rejects.toThrow(/Cliente não encontrado/)
  })
})

describe('buscar_clientes', () => {
  const busca = FERRAMENTAS.find(f => f.name === 'buscar_clientes')!
  it('exige 2 caracteres e devolve id, nome e documento', async () => {
    await expect(busca.executar({ texto: 'a' }, { db: {} as never, userId: 'u', nome: 'x' })).rejects.toThrow(/2 caracteres/)
    const db = { from: () => { const c: Record<string, unknown> = {}; for (const m of ['select', 'is', 'or', 'order']) c[m] = () => c; c.limit = async () => ({ data: [{ id: 'c1', nome: 'GOLD CURSOS', cpf_cnpj: null }], error: null }); return c } }
    expect(await busca.executar({ texto: 'gold' }, { db: db as never, userId: 'u', nome: 'x' })).toEqual([{ id: 'c1', nome: 'GOLD CURSOS', cpf_cnpj: null }])
  })
})

describe('horas_lancadas por cliente', () => {
  const CLIENTE = '22222222-2222-2222-2222-222222222222'
  const h = (id: string, cliente: string, min: number) => ({ id, inicio_em: '2026-12-08T15:00:00Z', cobravel: true, usa_duracao_manual: true, duracao_manual_minutos: min, cliente: { nome: cliente } })
  const db = () => {
    const consulta = (dados: unknown[]) => {
      const c: Record<string, unknown> = {}
      for (const m of ['select', 'eq', 'is', 'gte', 'lte', 'order', 'range']) c[m] = () => c
      c.then = (r: (v: unknown) => void) => r({ data: dados, error: null })
      return c
    }
    return { from: () => consulta([h('a', 'JOSE', 60)]), rpc: () => consulta([h('b', 'ORTOSAM', 45)]) }
  }
  const f = FERRAMENTAS.find(x => x.name === 'horas_lancadas')!
  type R = { total_minutos: number; lancamentos: { cliente: string }[] }

  it('soma também as horas dos processos em que ele é interessado, dizendo a empresa', async () => {
    const r = await f.executar({ cliente_id: CLIENTE }, { db: db(), userId: 'u1', nome: 'Débora' }) as R
    expect(r.total_minutos).toBe(105)
    expect(r.lancamentos.map(l => l.cliente).sort()).toEqual(['JOSE', 'ORTOSAM'])
  })
  it('pode ver só as do próprio cliente', async () => {
    const r = await f.executar({ cliente_id: CLIENTE, incluir_interessado: false }, { db: db(), userId: 'u1', nome: 'Débora' }) as R
    expect(r.total_minutos).toBe(60)
  })
})
