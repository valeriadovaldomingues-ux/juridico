import { describe, expect, it } from 'vitest'
import { PROMPT_DOCUMENTO_PESSOAL, normalizarExtracaoDocumentoPessoal } from './documento-pessoal'

// Dados fictícios.
const completo = {
  nome: ' Beltrana  Exemplo da Silva ', cpf: '11144477735', rg: 'MG-00.000.000 SSP/MG', nacionalidade: 'Brasileira',
  estadoCivil: 'Casada', profissao: null, endereco: 'Rua Exemplo, nº 10, bairro Centro, Belo Horizonte/MG, CEP 30000-000',
  cidade: 'Belo Horizonte', uf: 'mg', documentos: ['RG', 'Comprovante de residência (10/2026)'], alertas: ['Comprovante em nome de terceiro'],
}

describe('extração de documento pessoal', () => {
  it('normaliza texto, caixa, UF e formata o CPF válido', () => {
    const e = normalizarExtracaoDocumentoPessoal(completo)
    expect(e).toMatchObject({ nome: 'Beltrana Exemplo da Silva', cpf: '111.444.777-35', nacionalidade: 'brasileira', estadoCivil: 'casada', uf: 'MG', profissao: '' })
    expect(e.alertas).toEqual(['Comprovante em nome de terceiro'])
  })
  it('CPF inválido é mantido, mas gera alerta', () => {
    const e = normalizarExtracaoDocumentoPessoal({ ...completo, cpf: '111.111.111-11' })
    expect(e.cpf).toBe('111.111.111-11')
    expect(e.alertas.some(a => a.includes('CPF lido'))).toBe(true)
  })
  it('lista o que a IA não encontrou (profissão não é obrigatória)', () => {
    const e = normalizarExtracaoDocumentoPessoal({ nome: 'Fulano', documentos: [], alertas: [] })
    expect(e.camposAusentes).toEqual(['CPF', 'RG', 'nacionalidade', 'estado civil', 'endereço'])
  })
  it('resposta inválida não derruba', () => {
    expect(normalizarExtracaoDocumentoPessoal(null).camposAusentes).toContain('nome')
    expect(normalizarExtracaoDocumentoPessoal('lixo').documentos).toEqual([])
  })
  it('o prompt manda ignorar o resto do documento e não inventar', () => {
    expect(PROMPT_DOCUMENTO_PESSOAL).toContain('Ignore todo o resto')
    expect(PROMPT_DOCUMENTO_PESSOAL).toContain('Não invente')
  })
})
