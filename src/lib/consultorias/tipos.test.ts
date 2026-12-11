import { describe, expect, it } from 'vitest'
import { formatarTempo, podeMexerNaHora } from './tipos'

describe('formatarTempo', () => {
  it('escreve o tempo como a equipe fala', () => {
    expect(formatarTempo(0)).toBe('0min')
    expect(formatarTempo(45)).toBe('45min')
    expect(formatarTempo(60)).toBe('1h')
    expect(formatarTempo(90)).toBe('1h30')
    expect(formatarTempo(125)).toBe('2h05')
  })
})

describe('podeMexerNaHora', () => {
  it('quem lançou, gerente e sócio', () => {
    expect(podeMexerNaHora({ autor_id: 'u1' }, { id: 'u1', role: 'estagiario' })).toBe(true)
    expect(podeMexerNaHora({ autor_id: 'u1' }, { id: 'u2', role: 'gerente' })).toBe(true)
    expect(podeMexerNaHora({ autor_id: 'u1' }, { id: 'u2', role: 'socio' })).toBe(true)
    expect(podeMexerNaHora({ autor_id: 'u1' }, { id: 'u2', role: 'advogado' })).toBe(false)
    expect(podeMexerNaHora({ autor_id: null }, { id: 'u2', role: 'advogado' })).toBe(false)
  })
})
