import { describe, expect, it } from 'vitest'
import {
  MARKETING_PAPEIS, MARKETING_ROTA, podeEditar, podeVer, secoesVisiveis, veValoresFinanceiros,
} from './acesso'
import type { UserRole } from '@/types'

const TODOS: UserRole[] = ['socio', 'comercial', 'gerente', 'advogado', 'administrativo', 'estagiario', 'cliente']

describe('quem entra no módulo', () => {
  it('somente sócios e comercial', () => {
    expect([...MARKETING_PAPEIS].sort()).toEqual(['comercial', 'socio'])
    expect(MARKETING_ROTA).toBe('/marketing')
  })
  it.each(TODOS.filter(r => r !== 'socio' && r !== 'comercial'))('%s não vê nenhuma seção', (r) => {
    expect(secoesVisiveis(r)).toEqual([])
    expect(podeVer(r, 'dashboard')).toBe(false)
    expect(podeEditar(r, 'campanhas')).toBe(false)
  })
  it('papel ausente ou desconhecido não tem acesso', () => {
    expect(secoesVisiveis(null)).toEqual([])
    expect(secoesVisiveis(undefined)).toEqual([])
    expect(secoesVisiveis('hacker' as UserRole)).toEqual([])
  })
})

describe('sócios (Valéria e Cristiano)', () => {
  it('veem e editam todas as seções, inclusive auditoria e valores financeiros', () => {
    for (const s of ['dashboard', 'canais', 'campanhas', 'orcamento', 'solicitacoes', 'auditoria', 'funil', 'perdas'] as const) {
      expect(podeVer('socio', s)).toBe(true)
    }
    expect(podeEditar('socio', 'orcamento')).toBe(true)
    expect(veValoresFinanceiros('socio')).toBe(true)
  })
})

describe('comercial', () => {
  it('não vê investimento, orçamento, receita nem auditoria', () => {
    expect(veValoresFinanceiros('comercial')).toBe(false)
    for (const s of ['dashboard', 'canais', 'orcamento', 'solicitacoes', 'auditoria'] as const) {
      expect(podeVer('comercial', s)).toBe(false)
    }
  })
  it('vê o funil e a análise de perdas e trabalha neles', () => {
    expect(podeVer('comercial', 'funil')).toBe(true)
    expect(podeEditar('comercial', 'funil')).toBe(true)
    expect(podeEditar('comercial', 'perdas')).toBe(true)
  })
  it('vê campanhas só para consulta (para saber a origem do contato), sem editar', () => {
    expect(podeVer('comercial', 'campanhas')).toBe(true)
    expect(podeEditar('comercial', 'campanhas')).toBe(false)
  })
})
