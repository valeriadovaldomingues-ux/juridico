import { describe, expect, it } from 'vitest'
import { erroConsultoriaComoProcesso } from './consultoria'

describe('erroConsultoriaComoProcesso', () => {
  it('recusa consultoria sem número de processo e manda lançar horas pelo cliente', () => {
    expect(erroConsultoriaComoProcesso('Consultoria trabalhista — Acordos coletivos', null)).toMatch(/criar_compromisso/)
    expect(erroConsultoriaComoProcesso('CONSULTORIA extrajudicial', '  ')).toMatch(/cliente_id/)
  })

  it('aceita quando há número de processo, ou quando o título não é consultoria', () => {
    expect(erroConsultoriaComoProcesso('Consultoria sobre a ação', '0000581-70.2026.5.08.0126')).toBeNull()
    expect(erroConsultoriaComoProcesso('RECLAMAÇÃO TRABALHISTA', null)).toBeNull()
  })
})
