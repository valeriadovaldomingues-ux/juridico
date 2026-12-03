// Procuração de pessoa física preenchida na tela (sem depender do cadastro do cliente).
// Mesmo modelo do escritório da procuração de PJ: título espaçado → parágrafo único (qualificação,
// outorgados, poderes e, se houver, "especialmente na ação…") → "Cidade/UF, data." → assinatura.
// Regra da Valéria (03/12/2026): NUNCA poder para receber citação.
// Lógica pura: sem banco, rede ou PDF — testável.

import type { Assinante } from './pdf'
import { OUTORGADOS_MODELO, PODERES_MODELO, localDataProcuracao, trechoProcesso } from './procuracao-pj'

export interface DadosProcuracaoPF {
  nome: string
  nacionalidade: string
  estadoCivil: string
  profissao?: string
  cpf: string
  rg?: string
  /** endereço completo, já com bairro, cidade/UF e CEP */
  endereco: string
  /** cidade e UF da linha da data (padrão Belo Horizonte/MG) */
  cidade?: string
  uf?: string
  /** poderes além dos gerais: "…, em especial para …" */
  poderesEspecificos?: string
  acao?: string
  processo?: string
  parteContraria?: string
}

const limpa = (s: string | undefined | null): string => (s ?? '').replace(/\s+/g, ' ').trim()

/** Procuração nunca leva poder de receber citação: o texto livre de poderes não pode mencioná-lo. */
export function mencionaCitacao(texto: string | undefined | null): boolean {
  return /cita[çc]/i.test(texto ?? '')
}

export function qualificacaoProcuracaoPF(d: DadosProcuracaoPF): string {
  const estado = [limpa(d.nacionalidade), limpa(d.estadoCivil), limpa(d.profissao)].filter(Boolean).join(', ')
  const docs = [`portador(a) do CPF/MF nº ${limpa(d.cpf)}`, limpa(d.rg) ? `RG nº ${limpa(d.rg)}` : ''].filter(Boolean).join(' e ')
  return `${limpa(d.nome)}, ${estado}, ${docs}, residente e domiciliado(a) na ${limpa(d.endereco)}`
}

export function corpoProcuracaoPF(d: DadosProcuracaoPF): string {
  const especifico = limpa(d.poderesEspecificos) ? `, em especial para ${limpa(d.poderesEspecificos).replace(/[.;]+$/, '')}` : ''
  return (
    `${qualificacaoProcuracaoPF(d)}, por este instrumento particular de PROCURAÇÃO, ${OUTORGADOS_MODELO}, ` +
    `${PODERES_MODELO}${especifico}${trechoProcesso(d)}.`
  )
}

export function localDataProcuracaoPF(d: Pick<DadosProcuracaoPF, 'cidade' | 'uf'>, data: Date = new Date()): string {
  return localDataProcuracao(d, data)
}

export function assinantesProcuracaoPF(d: Pick<DadosProcuracaoPF, 'nome'>): Assinante[] {
  return [{ nome: limpa(d.nome) }]
}

/** Campos obrigatórios que faltam (a tela impede gerar enquanto houver algum). */
export function camposFaltantesProcuracaoPF(d: Pick<DadosProcuracaoPF, 'nome' | 'nacionalidade' | 'estadoCivil' | 'cpf' | 'endereco'>): string[] {
  const falta: string[] = []
  if (!limpa(d.nome)) falta.push('nome completo')
  if (!limpa(d.nacionalidade)) falta.push('nacionalidade')
  if (!limpa(d.estadoCivil)) falta.push('estado civil')
  if (!limpa(d.cpf)) falta.push('CPF')
  if (!limpa(d.endereco)) falta.push('endereço')
  return falta
}
