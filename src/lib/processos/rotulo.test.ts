import { describe, expect, it } from 'vitest'
import { rotuloProcesso } from './rotulo'

describe('rotuloProcesso: regra única da coluna "Processo"', () => {
  it('linha 1 é sempre o número; linha 2 é o tipo de ação', () => {
    expect(rotuloProcesso({ numero_processo: '0000581-70.2026.5.08.0126', titulo: 'RECLAMAÇÃO TRABALHISTA' }))
      .toEqual({ principal: '0000581-70.2026.5.08.0126', secundario: 'Reclamação trabalhista', semNumero: false })
  })

  it('texto em maiúsculas e sem acento vira frase legível, com os acentos mais comuns', () => {
    expect(rotuloProcesso({ numero_processo: '1', titulo: 'ACAO DE EXECUCAO FISCAL' }).secundario).toBe('Ação de execução fiscal')
    expect(rotuloProcesso({ numero_processo: '1', titulo: 'ACAO DE COBRANCA' }).secundario).toBe('Ação de cobrança')
    expect(rotuloProcesso({ numero_processo: '1', titulo: 'AÇÃO PENAL - PROCEDIMENTO ORDINÁRIO' }).secundario).toBe('Ação penal - procedimento ordinário')
  })

  it('título já escrito em letras mistas não é mexido', () => {
    expect(rotuloProcesso({ numero_processo: '1', titulo: 'GWS x Barma – Devolução da sala 1402' }).secundario).toBe('GWS x Barma – Devolução da sala 1402')
  })

  it('tira aspas do número e descarta título que é lixo ("-", "Processo linha N", o próprio número)', () => {
    expect(rotuloProcesso({ numero_processo: '"913604160"', titulo: '"913604160"' })).toEqual({ principal: '913604160', secundario: null, semNumero: false })
    expect(rotuloProcesso({ numero_processo: '0838950.14.2013.8.13.0079', titulo: '-' }).secundario).toBeNull()
    expect(rotuloProcesso({ numero_processo: '0838950.14.2013.8.13.0079', titulo: '—' }).secundario).toBeNull()
    expect(rotuloProcesso({ numero_processo: null, titulo: 'Processo linha 2912' })).toEqual({ principal: 'Sem número', secundario: null, semNumero: true })
  })

  it('sem número: a linha 1 diz "Sem número" e o título continua aparecendo na linha 2', () => {
    expect(rotuloProcesso({ numero_processo: null, titulo: 'Consultoria trabalhista — Acordos' })).toEqual({ principal: 'Sem número', secundario: 'Consultoria trabalhista — Acordos', semNumero: true })
    expect(rotuloProcesso({ numero_processo: '   ', titulo: '' })).toEqual({ principal: 'Sem número', secundario: null, semNumero: true })
  })

  it('número com mesma sequência de dígitos do título não repete', () => {
    expect(rotuloProcesso({ numero_processo: '5031581-09.2018.8.13.0024', titulo: '50315810920188130024' }).secundario).toBeNull()
  })
})
