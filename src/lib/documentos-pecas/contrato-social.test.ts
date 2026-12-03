import { describe, expect, it } from 'vitest'
import { normalizarExtracaoContratoSocial, signatariosSugeridos } from './contrato-social'

describe('normalizarExtracaoContratoSocial', () => {
  const ok = {
    razaoSocial: ' EMPRESA  EXEMPLO LTDA. ', cnpj: '11222333000181', endereco: 'Rua 10, Goiânia/GO', cidade: 'Goiânia', uf: 'go',
    pessoas: [{ nome: 'Fulano Exemplo', cargo: 'Administrador', administra: true }, { nome: 'Sicrano Exemplo', cargo: 'sócio', administra: false }],
    formaDeRepresentacao: 'isoladamente', clausulaRepresentacao: "'A administração caberá ao sócio Fulano.'", documentos: ['Contrato social, 2015'], alertas: [],
  }

  it('limpa espaços, formata o CNPJ válido e padroniza UF e cargo', () => {
    const r = normalizarExtracaoContratoSocial(ok)
    expect(r.razaoSocial).toBe('EMPRESA EXEMPLO LTDA.')
    expect(r.cnpj).toBe('11.222.333/0001-81')
    expect(r.uf).toBe('GO')
    expect(r.pessoas[0]).toEqual({ nome: 'Fulano Exemplo', cargo: 'administrador', administra: true })
    expect(r.alertas).toEqual([])
    expect(r.camposAusentes).toEqual([])
  })

  it('CNPJ com dígito errado vira alerta (não é descartado nem "corrigido")', () => {
    const r = normalizarExtracaoContratoSocial({ ...ok, cnpj: '11.222.333/0001-82' })
    expect(r.cnpj).toBe('11.222.333/0001-82')
    expect(r.alertas.some(a => /dígitos verificadores/.test(a))).toBe(true)
  })

  it('campos ausentes são listados; resposta lixo não derruba', () => {
    const r = normalizarExtracaoContratoSocial({ razaoSocial: null, cnpj: null, endereco: null, pessoas: 'x', formaDeRepresentacao: 'qualquer' })
    expect(r.camposAusentes).toEqual(['razão social', 'CNPJ', 'endereço da sede', 'administrador'])
    expect(r.formaDeRepresentacao).toBeNull()
    expect(r.alertas.some(a => /não deixou claro/.test(a))).toBe(true)
    expect(normalizarExtracaoContratoSocial(null).pessoas).toEqual([])
  })

  it('só administradores vêm marcados para assinar', () => {
    expect(signatariosSugeridos(normalizarExtracaoContratoSocial(ok).pessoas).map(p => p.nome)).toEqual(['Fulano Exemplo'])
  })
})
