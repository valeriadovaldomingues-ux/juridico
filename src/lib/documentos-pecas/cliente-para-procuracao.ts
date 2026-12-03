// Preenche a procuração (PF ou PJ) a partir do cadastro de um cliente. Lógica pura — testável.
// Só devolve o que existe no cadastro; o que faltar a pessoa completa na tela antes de gerar.

import { enderecoCompleto, type ClienteQualificacao } from './qualificacao'
import type { DadosProcuracaoPF } from './procuracao-pf'

const limpa = (s: string | null | undefined): string => (s ?? '').replace(/\s+/g, ' ').trim()

/** Endereço do cadastro em uma linha; vazio quando o cadastro não tem endereço. */
export function enderecoDoCadastro(c: ClienteQualificacao): string {
  if (!limpa(c.endereco)) return ''
  return limpa(enderecoCompleto(c))
}

export function ehPessoaJuridica(c: Pick<ClienteQualificacao, 'tipo_pessoa'>): boolean {
  return c.tipo_pessoa === 'pj'
}

export function dadosPFDoCliente(c: ClienteQualificacao): Pick<DadosProcuracaoPF, 'nome' | 'nacionalidade' | 'estadoCivil' | 'profissao' | 'cpf' | 'rg' | 'endereco' | 'cidade' | 'uf'> {
  return {
    nome: limpa(c.nome),
    nacionalidade: limpa(c.nacionalidade),
    estadoCivil: limpa(c.estado_civil),
    profissao: limpa(c.profissao),
    cpf: limpa(c.cpf_cnpj),
    rg: limpa(c.rg),
    endereco: enderecoDoCadastro(c),
    cidade: limpa(c.cidade),
    uf: limpa(c.uf).toUpperCase(),
  }
}

export interface DadosPJDoCliente {
  razaoSocial: string
  cnpj: string
  sede: string
  cidade: string
  uf: string
  /** representante cadastrado (só o nome); vazio quando não há */
  representante: string
}

export function dadosPJDoCliente(c: ClienteQualificacao): DadosPJDoCliente {
  return {
    razaoSocial: limpa(c.nome),
    cnpj: limpa(c.cpf_cnpj),
    sede: enderecoDoCadastro(c),
    cidade: limpa(c.cidade),
    uf: limpa(c.uf).toUpperCase(),
    representante: limpa(c.socio_representante),
  }
}
