import { describe, it, expect } from 'vitest'
import { STATUS_PROCESSO, ROTULO_STATUS_PROCESSO, statusProcessoValido, STATUS_EM_ANDAMENTO, STATUS_FORA_DO_ACOMPANHAMENTO, STATUS_NA_PESQUISA } from './processo-status'

describe('status do processo', () => {
  it('inclui substabelecido além dos quatro que já existiam', () => {
    expect([...STATUS_PROCESSO]).toEqual(['ativo', 'suspenso', 'substabelecido', 'arquivado', 'encerrado'])
  })
  it('todo status tem rótulo em português', () => {
    expect(ROTULO_STATUS_PROCESSO.substabelecido).toBe('Substabelecido')
    for (const s of STATUS_PROCESSO) expect(ROTULO_STATUS_PROCESSO[s]).toBeTruthy()
  })
  it('valida valores aceitos e recusa os desconhecidos', () => {
    expect(statusProcessoValido('substabelecido')).toBe(true)
    expect(statusProcessoValido('baixado')).toBe(false)
    expect(statusProcessoValido(undefined)).toBe(false)
  })
  it('substabelecido = repassado a outro advogado, não acompanhamos mais: fica fora das listas de trabalho e dos relatórios', () => {
    expect([...STATUS_EM_ANDAMENTO]).toEqual(['ativo', 'suspenso'])
    expect([...STATUS_FORA_DO_ACOMPANHAMENTO]).toEqual(['substabelecido', 'arquivado', 'encerrado'])
  })
})

import { validarSubstabelecimento, dataSubstabelecimentoParaGravar } from './processo-status'

describe('pesquisa de processos', () => {
  it('o substabelecido continua aparecendo na pesquisa (arquivado e baixado não)', () => {
    expect([...STATUS_NA_PESQUISA]).toEqual(['ativo', 'suspenso', 'substabelecido'])
  })
})

describe('data do substabelecimento (quando o processo foi efetivamente passado a outro advogado)', () => {
  const hoje = '2026-12-17'
  it('com o status substabelecido a data é obrigatória', () => {
    expect(validarSubstabelecimento('substabelecido', '', hoje)).toMatch(/data em que o processo foi passado/i)
    expect(validarSubstabelecimento('substabelecido', null, hoje)).toMatch(/data/i)
  })
  it('recusa data inválida e data no futuro', () => {
    expect(validarSubstabelecimento('substabelecido', '31/12/2026', hoje)).toMatch(/AAAA-MM-DD|inválida/i)
    expect(validarSubstabelecimento('substabelecido', '2026-12-18', hoje)).toMatch(/futuro/i)
    expect(validarSubstabelecimento('substabelecido', '2026-02-30', hoje)).toMatch(/inválida/i)
  })
  it('aceita hoje e datas passadas', () => {
    expect(validarSubstabelecimento('substabelecido', '2026-12-17', hoje)).toBeNull()
    expect(validarSubstabelecimento('substabelecido', '2026-11-03', hoje)).toBeNull()
  })
  it('para os outros status não exige nada', () => {
    expect(validarSubstabelecimento('ativo', '', hoje)).toBeNull()
  })
  it('só grava a data quando o status é substabelecido; nos outros limpa', () => {
    expect(dataSubstabelecimentoParaGravar('substabelecido', '2026-11-03')).toBe('2026-11-03')
    expect(dataSubstabelecimentoParaGravar('ativo', '2026-11-03')).toBeNull()
    expect(dataSubstabelecimentoParaGravar('substabelecido', '')).toBeNull()
  })
})
