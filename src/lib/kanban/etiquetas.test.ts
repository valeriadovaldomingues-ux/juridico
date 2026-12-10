import { describe, expect, it } from 'vitest'
import { COR_PADRAO_ETIQUETA, LIMITE_NOME_ETIQUETA, PALETA_ETIQUETAS, corDaEtiqueta, ehCorDeEtiqueta, limparNomeDaEtiqueta, podeMexerNaEtiqueta } from './etiquetas'
import { filtrarTarefasPorBusca } from '@/lib/kanban.service'
import type { KanbanTask } from '@/types/kanban'

describe('cores das etiquetas', () => {
  it('a paleta tem cores distintas, cada uma com nome e classes prontas', () => {
    const chaves = PALETA_ETIQUETAS.map(c => c.chave)
    expect(new Set(chaves).size).toBe(chaves.length)
    expect(chaves.length).toBeGreaterThanOrEqual(8)
    for (const c of PALETA_ETIQUETAS) {
      expect(c.rotulo).toBeTruthy()
      expect(c.classes).toMatch(/bg-/)
    }
  })

  it('só aceita cor que está na paleta', () => {
    expect(ehCorDeEtiqueta('verde')).toBe(true)
    expect(ehCorDeEtiqueta('rosa-choque')).toBe(false)
    expect(ehCorDeEtiqueta('')).toBe(false)
    expect(ehCorDeEtiqueta(undefined)).toBe(false)
    expect(ehCorDeEtiqueta('#ff0000')).toBe(false)
  })

  it('cor desconhecida vira a cor padrão (etiqueta nunca fica sem cor na tela)', () => {
    expect(corDaEtiqueta('qualquer').chave).toBe(COR_PADRAO_ETIQUETA)
    expect(corDaEtiqueta('vermelho').chave).toBe('vermelho')
  })
})

describe('limparNomeDaEtiqueta', () => {
  it('nome é opcional: vazio é aceito (etiqueta só de cor)', () => {
    expect(limparNomeDaEtiqueta('')).toBe('')
    expect(limparNomeDaEtiqueta('   ')).toBe('')
    expect(limparNomeDaEtiqueta(undefined)).toBe('')
    expect(limparNomeDaEtiqueta(null)).toBe('')
  })

  it('tira espaços, junta repetidos e corta no limite', () => {
    expect(limparNomeDaEtiqueta('  Urgente   hoje ')).toBe('Urgente hoje')
    expect(limparNomeDaEtiqueta('a'.repeat(LIMITE_NOME_ETIQUETA + 5))).toHaveLength(LIMITE_NOME_ETIQUETA)
  })

  it('tira quebra de linha e tab; o que não é texto vira vazio', () => {
    expect(limparNomeDaEtiqueta('Pra\nfazer\t já')).toBe('Pra fazer já')
    expect(limparNomeDaEtiqueta(42)).toBe('')
  })
})

describe('quem pode editar ou apagar uma etiqueta', () => {
  it('quem criou, sócio e gerente; os demais não', () => {
    expect(podeMexerNaEtiqueta({ criado_por: 'u1' }, { id: 'u1', role: 'estagiario' })).toBe(true)
    expect(podeMexerNaEtiqueta({ criado_por: 'u1' }, { id: 'u2', role: 'socio' })).toBe(true)
    expect(podeMexerNaEtiqueta({ criado_por: 'u1' }, { id: 'u2', role: 'gerente' })).toBe(true)
    expect(podeMexerNaEtiqueta({ criado_por: 'u1' }, { id: 'u2', role: 'advogado' })).toBe(false)
  })

  it('etiqueta sem dono (criador removido) só sócio e gerente mexem', () => {
    expect(podeMexerNaEtiqueta({ criado_por: null }, { id: 'u2', role: 'estagiario' })).toBe(false)
    expect(podeMexerNaEtiqueta({ criado_por: null }, { id: 'u2', role: 'socio' })).toBe(true)
  })
})

describe('a busca do quadro acha cartão pelo nome da etiqueta', () => {
  const cartao = (id: string, titulo: string, etiquetas: Array<{ nome: string; cor: string }>) => ({
    id, titulo, status: 'a_fazer', prioridade: 'media', ordem: 0, created_at: '2026-12-01',
    kanban_cartao_etiquetas: etiquetas.map((e, i) => ({ etiqueta: { id: `${id}-${i}`, ...e } })),
  }) as unknown as KanbanTask

  it('acha por parte do nome, sem acento e sem diferenciar maiúsculas', () => {
    const tasks = [cartao('a', 'Prazo A', [{ nome: 'Pendência do cliente', cor: 'laranja' }]), cartao('b', 'Prazo B', [])]
    expect(filtrarTarefasPorBusca(tasks, 'pendencia cliente').map(t => t.id)).toEqual(['a'])
  })

  it('etiqueta sem nome (só cor) não atrapalha a busca', () => {
    const tasks = [cartao('a', 'Prazo A', [{ nome: '', cor: 'verde' }])]
    expect(filtrarTarefasPorBusca(tasks, 'prazo').map(t => t.id)).toEqual(['a'])
  })
})
