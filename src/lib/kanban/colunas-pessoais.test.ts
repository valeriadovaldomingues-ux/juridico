import { describe, expect, it } from 'vitest'
import { LIMITE_NOME_COLUNA, limparNomeDaColuna, nomesDasColunas } from './colunas-pessoais'

describe('limparNomeDaColuna', () => {
  it('tira espaços das pontas e junta espaços repetidos', () => {
    expect(limparNomeDaColuna('  Em   análise  ')).toBe('Em análise')
  })

  it('vazio ou só espaços não é nome (volta ao nome original)', () => {
    expect(limparNomeDaColuna('')).toBeNull()
    expect(limparNomeDaColuna('   ')).toBeNull()
    expect(limparNomeDaColuna(null)).toBeNull()
    expect(limparNomeDaColuna(undefined)).toBeNull()
  })

  it('não aceita o que não é texto', () => {
    expect(limparNomeDaColuna(42)).toBeNull()
    expect(limparNomeDaColuna({})).toBeNull()
  })

  it('corta no limite de caracteres', () => {
    const longo = 'a'.repeat(LIMITE_NOME_COLUNA + 10)
    expect(limparNomeDaColuna(longo)).toHaveLength(LIMITE_NOME_COLUNA)
  })

  it('tira caracteres de controle (quebra de linha, tab)', () => {
    expect(limparNomeDaColuna('Pra\nfazer\t hoje')).toBe('Pra fazer hoje')
  })
})

describe('nomesDasColunas', () => {
  it('sem nomes salvos, usa os nomes originais', () => {
    expect(nomesDasColunas({})).toEqual({
      a_fazer: 'A Fazer', fazendo: 'Fazendo', com_pendencia: 'Com Pendência', concluido: 'Concluído',
    })
  })

  it('o nome salvo vale só para a coluna dele', () => {
    const nomes = nomesDasColunas({ fazendo: 'Em andamento' })
    expect(nomes.fazendo).toBe('Em andamento')
    expect(nomes.a_fazer).toBe('A Fazer')
  })

  it('nome salvo vazio ou inválido cai no original', () => {
    expect(nomesDasColunas({ fazendo: '   ' }).fazendo).toBe('Fazendo')
  })

  it('ignora coluna que não existe', () => {
    expect(Object.keys(nomesDasColunas({ qualquer: 'x' } as never))).toHaveLength(4)
  })
})
