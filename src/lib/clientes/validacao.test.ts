import { describe, expect, it } from 'vitest'
import { validarCampoCliente } from './validacao'

describe('validarCampoCliente', () => {
  it('só o nome é obrigatório', () => {
    expect(validarCampoCliente('nome', '   ', 'juridica')).toBe('Nome é obrigatório')
    expect(validarCampoCliente('nome', 'Gold Cursos', 'juridica')).toBeNull()
  })

  it('empresa sem e-mail, telefone, celular, CEP e CNPJ pode ser cadastrada', () => {
    for (const campo of ['email', 'telefone', 'celular', 'cep', 'cpf_cnpj'] as const) {
      expect(validarCampoCliente(campo, '', 'juridica')).toBeNull()
    }
  })

  it('pessoa física sem CPF também pode ser cadastrada', () => {
    expect(validarCampoCliente('cpf_cnpj', '', 'fisica')).toBeNull()
  })

  it('o que for preenchido continua sendo conferido', () => {
    expect(validarCampoCliente('email', 'sem-arroba', 'juridica')).toBe('E-mail inválido')
    expect(validarCampoCliente('email', 'contato@empresa.com.br', 'juridica')).toBeNull()
    expect(validarCampoCliente('cpf_cnpj', '123.456', 'fisica')).toBe('CPF incompleto')
    expect(validarCampoCliente('cpf_cnpj', '111.111.111-11', 'fisica')).toBe('CPF inválido')
    expect(validarCampoCliente('cep', '3010', 'juridica')).toBe('CEP incompleto')
  })

  it('telefone aceita número local sem DDD (8 dígitos), mas não número cortado', () => {
    expect(validarCampoCliente('telefone', '3333-4444', 'juridica')).toBeNull()
    expect(validarCampoCliente('celular', '(31) 99999-8888', 'juridica')).toBeNull()
    expect(validarCampoCliente('telefone', '333-44', 'juridica')).toBe('Número incompleto')
  })
})
