import { describe, expect, it } from 'vitest'
import { dadosPFDoCliente, dadosPJDoCliente, ehPessoaJuridica, enderecoDoCadastro } from './cliente-para-procuracao'
import type { ClienteQualificacao } from './qualificacao'

// Dados fictícios.
const pf: ClienteQualificacao = {
  nome: ' Beltrana  Exemplo ', tipo_pessoa: 'pf', cpf_cnpj: '111.444.777-35', rg: 'MG-1', nacionalidade: 'brasileira',
  estado_civil: 'casada', profissao: 'empresária', socio_representante: null, endereco: 'Rua Exemplo', numero: '10',
  complemento: null, bairro: 'Centro', cidade: 'Belo Horizonte', uf: 'mg', cep: '30000-000',
}
const pj: ClienteQualificacao = { ...pf, nome: 'EMPRESA EXEMPLO LTDA.', tipo_pessoa: 'pj', cpf_cnpj: '11.222.333/0001-81', socio_representante: 'Fulano de Tal' }

describe('cadastro → procuração', () => {
  it('PF: leva o que existe e normaliza espaços e UF', () => {
    const d = dadosPFDoCliente(pf)
    expect(d).toMatchObject({ nome: 'Beltrana Exemplo', nacionalidade: 'brasileira', estadoCivil: 'casada', cpf: '111.444.777-35', uf: 'MG' })
    expect(d.endereco).toBe('Rua Exemplo, 10, bairro Centro, Belo Horizonte/mg, CEP: 30000-000')
  })
  it('campos ausentes viram vazio (a pessoa completa na tela)', () => {
    const d = dadosPFDoCliente({ ...pf, rg: null, profissao: null, estado_civil: null, endereco: null })
    expect(d).toMatchObject({ rg: '', profissao: '', estadoCivil: '', endereco: '' })
  })
  it('sem endereço no cadastro não devolve o aviso "[endereço não cadastrado]"', () => {
    expect(enderecoDoCadastro({ ...pf, endereco: null })).toBe('')
  })
  it('PJ: razão social, CNPJ, sede e representante só pelo nome', () => {
    const d = dadosPJDoCliente(pj)
    expect(d).toMatchObject({ razaoSocial: 'EMPRESA EXEMPLO LTDA.', cnpj: '11.222.333/0001-81', representante: 'Fulano de Tal', uf: 'MG' })
    expect(dadosPJDoCliente({ ...pj, socio_representante: null }).representante).toBe('')
  })
  it('reconhece pessoa jurídica', () => {
    expect(ehPessoaJuridica(pj)).toBe(true)
    expect(ehPessoaJuridica(pf)).toBe(false)
  })
})
