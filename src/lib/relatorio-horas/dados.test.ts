import { describe, expect, it } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { buscarHoras } from './dados'

const hora = (id: string, extra: Record<string, unknown> = {}) => ({
  id, inicio_em: '2026-12-10T15:00:00Z', duracao_calculada_minutos: null, duracao_manual_minutos: 30, usa_duracao_manual: true,
  status_cobranca: 'pendente', descricao_atividade: id, criado_por: 'u1', processo_id: null, observacoes: null, fim_em: null,
  processo: null, agenda_item: null, cliente: { nome: 'JOSE' }, ...extra,
})

function banco(proprias: unknown[], interessado: unknown[], erroInteressado?: string) {
  const chamadas: string[] = []
  const consulta = (dados: unknown[], erro?: string) => {
    const c: Record<string, unknown> = {}
    for (const m of ['select', 'eq', 'neq', 'gte', 'lte', 'order', 'range']) c[m] = () => c
    c.maybeSingle = async () => ({ data: { nome: 'JOSE' }, error: null })
    c.then = (r: (v: unknown) => void) => r({ data: erro ? null : dados, error: erro ? { message: erro } : null })
    return c
  }
  const db = {
    from: (t: string) => consulta(t === 'agenda_time_entries' ? proprias : []),
    rpc: (nome: string) => {
      chamadas.push(nome)
      if (nome === 'horas_do_interessado') return consulta(interessado, erroInteressado)
      return Promise.resolve({ data: [{ id: 'u1', nome: 'Débora' }], error: null })
    },
  }
  return { db: db as unknown as SupabaseClient, chamadas }
}

const periodo = { clienteId: 'c1', de: '2026-12-01', ate: '2026-12-31' }
const daOrtosam = { cliente: { nome: 'ORTOSAM' }, agenda_item: { titulo: 'Petição', processo: { numero_processo: '0718976' } } }

describe('buscarHoras com processos em que a pessoa é interessada', () => {
  it('soma as horas da empresa atendida, em ordem de data, dizendo de quem são', async () => {
    const { db } = banco(
      [hora('propria', { inicio_em: '2026-12-12T15:00:00Z' })],
      [hora('ortosam', { ...daOrtosam, duracao_manual_minutos: 45 })],
    )
    const r = await buscarHoras(db, periodo)
    expect(r.linhas.map(l => [l.id, l.clienteAtendido])).toEqual([['ortosam', 'ORTOSAM'], ['propria', null]])
    expect(r.linhas[0].processo).toBe('0718976')
    expect(r.totalMinutos).toBe(75)
    expect(r.repetidas).toBe(0)
  })

  it('marca os dois lados quando a mesma pessoa lançou o mesmo tempo no mesmo dia', async () => {
    const { db } = banco([hora('copia'), hora('outra', { duracao_manual_minutos: 5 })], [hora('ortosam', daOrtosam)])
    const r = await buscarHoras(db, periodo)
    expect(r.linhas.filter(l => l.repetida).map(l => l.id).sort()).toEqual(['copia', 'ortosam'])
    expect(r.repetidas).toBe(1)
  })

  it('pode ser desligado', async () => {
    const { db, chamadas } = banco([hora('propria')], [hora('ortosam', daOrtosam)])
    const r = await buscarHoras(db, { ...periodo, incluirInteressado: false })
    expect(r.linhas.map(l => l.id)).toEqual(['propria'])
    expect(chamadas).not.toContain('horas_do_interessado')
  })

  it('não entrega relatório incompleto quando a busca do interessado falha', async () => {
    const { db } = banco([hora('propria')], [], 'falhou')
    await expect(buscarHoras(db, periodo)).rejects.toThrow('falhou')
  })
})
