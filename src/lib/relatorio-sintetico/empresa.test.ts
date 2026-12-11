import { describe, expect, it } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { bancoFalso } from '@/lib/kanban/testing/banco'
import { montarRelatorioSinteticoDaEmpresa } from './dados'

const ACME = '11111111-1111-4111-8111-111111111111'
const OUTRA = '22222222-2222-4222-8222-222222222222'

function banco() {
  return bancoFalso({
    clientes: [
      { id: ACME, nome: 'ACME INDÚSTRIA LTDA' },
      { id: OUTRA, nome: 'OUTRA EMPRESA LTDA' },
    ],
    processos: [
      { id: 'p1', cliente_id: ACME, numero_processo: '5000001-11.2024.8.13.0024', titulo: 'AÇÃO DE COBRANÇA', area_direito: 'civil', status: 'ativo', advogado_caso_id: 'u1', observacoes: null },
      { id: 'p2', cliente_id: ACME, numero_processo: '5000002-22.2023.8.13.0024', titulo: 'EXECUÇÃO', area_direito: 'civil', status: 'arquivado', advogado_caso_id: null, observacoes: null },
      { id: 'p3', cliente_id: OUTRA, numero_processo: '5000003-33.2022.8.13.0024', titulo: 'TRABALHISTA', area_direito: 'trabalhista', status: 'ativo', advogado_caso_id: null, observacoes: null },
    ],
    partes_processo: [
      { processo_id: 'p1', pessoa_nome: 'FULANO DE TAL', tipo_parte: 'reu', observacoes: null },
      { processo_id: 'p3', pessoa_nome: 'BELTRANO', tipo_parte: 'reu', observacoes: null },
    ],
    processo_andamentos: [
      { processo_id: 'p1', data_andamento: '2026-11-05', tipo: 'decisao', titulo: 'Decisão', descricao: 'Sentença de procedência.' },
      { processo_id: 'p3', data_andamento: '2026-11-06', tipo: 'despacho', titulo: 'Despacho', descricao: 'Do outro cliente.' },
    ],
    profiles: [{ id: 'u1', nome: 'Cristiano Pessoa' }],
  }).db as unknown as SupabaseClient
}

describe('relatório sintético por empresa (cliente)', () => {
  it('traz só os processos da empresa escolhida, com partes e andamentos', async () => {
    const r = await montarRelatorioSinteticoDaEmpresa(banco(), ACME, new Date('2026-12-11T12:00:00Z'))
    expect(r?.pessoa).toBe('ACME INDÚSTRIA LTDA')
    expect(r?.processos.map(p => p.id)).toEqual(['p1', 'p2']) // ativo primeiro
    const p1 = r!.processos[0]
    expect(p1.partes.map(x => x.nome)).toEqual(['FULANO DE TAL'])
    expect(p1.andamentos.map(a => a.descricao)).toEqual(['Sentença de procedência.'])
    expect(p1.advogado).toBe('Cristiano Pessoa')
    expect(p1.qualificacaoDaPessoa).toBeNull()
    expect(JSON.stringify(r)).not.toMatch(/BELTRANO|outro cliente/i)
  })

  it('empresa sem processos gera relatório vazio', async () => {
    const db = bancoFalso({ clientes: [{ id: ACME, nome: 'ACME' }] }).db as unknown as SupabaseClient
    const r = await montarRelatorioSinteticoDaEmpresa(db, ACME)
    expect(r).toMatchObject({ pessoa: 'ACME', processos: [] })
  })

  it('empresa que não existe devolve null', async () => {
    expect(await montarRelatorioSinteticoDaEmpresa(banco(), '33333333-3333-4333-8333-333333333333')).toBeNull()
  })
})
