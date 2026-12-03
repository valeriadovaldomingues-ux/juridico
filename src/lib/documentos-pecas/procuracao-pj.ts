// Procuração de pessoa jurídica no modelo do escritório (referência: procuração da GO DESIGN).
// Estrutura: título espaçado → parágrafo único (qualificação da empresa, representante só pelo NOME,
// outorgados, poderes e, se houver, "especialmente na ação…") → "Cidade/UF, data." → assinatura
// (razão social + "(nome do representante)").
// Lógica pura: sem banco, rede ou PDF — testável. O PDF é montado por `gerarPecaPdfBytes` (pdf.ts).

import type { Assinante } from './pdf'

export interface RepresentanteProcuracao {
  nome: string
  /** "administrador", "sócio-administrador", "diretor"… (padrão: "administrador") */
  cargo?: string
}

export interface DadosProcuracaoPJ {
  razaoSocial: string
  cnpj: string
  /** endereço completo da sede, já com cidade/UF e CEP */
  sede: string
  /** cidade e UF do outorgante — vão na linha da data ("Goiânia/GO, 1º de dezembro de 2026.") */
  cidade?: string
  uf?: string
  /** quem assina (um ou mais) */
  representantes: RepresentanteProcuracao[]
  /** o contrato social exige assinatura em conjunto */
  assinaturaConjunta?: boolean
  /** procuração para um processo específico (tudo opcional) */
  acao?: string
  processo?: string
  parteContraria?: string
}

// Outorgados e poderes: texto do modelo oficial (procuração GO DESIGN).
export const OUTORGADOS_MODELO =
  'nomeia e constitui seus bastantes procuradores os advogados Cristiano Pessoa Sousa, inscrito na Ordem dos ' +
  'Advogados do Brasil no Conselho Seccional de Minas Gerais sob o nº 88.465, brasileiro, casado, e Valéria ' +
  'Ferreira do Val Domingues Pessoa, inscrita na Ordem dos Advogados do Brasil no Conselho Seccional de Minas ' +
  'Gerais sob o nº 98.185, brasileira, casada, ambos com endereço profissional à Rua Gonçalves Dias, nº 874, 8º ' +
  'andar, bairro Savassi – Belo Horizonte/MG'

export const PODERES_MODELO =
  'atribuindo-lhes poderes para o foro em geral e especiais para propor todos os tipos de ações, transigir, ' +
  'recorrer, receber e dar quitações, fazer levantamentos e depósitos, desistir, conjunta ou separadamente, ' +
  'tudo em defesa dos legítimos interesses do outorgante'

const CARGO_PADRAO = 'administrador'
const CIDADE_PADRAO = 'Belo Horizonte'
const UF_PADRAO = 'MG'

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']

const limpa = (s: string | undefined | null): string => (s ?? '').replace(/\s+/g, ' ').trim()

/** "administrador" → "administradores"; "sócio-administrador" → "sócios-administradores". */
export function pluralizarCargo(cargo: string): string {
  return cargo
    .split('-')
    .map(p => (/[rz]$/i.test(p) ? `${p}es` : /s$/i.test(p) ? p : `${p}s`))
    .join('-')
}

function listaComE(nomes: string[]): string {
  if (nomes.length <= 1) return nomes[0] ?? ''
  return `${nomes.slice(0, -1).join(', ')} e ${nomes[nomes.length - 1]}`
}

/** Trecho "neste ato representada por seu administrador, Fulano" (ou "por seus administradores, A e B, em conjunto"). */
export function trechoRepresentacao(d: Pick<DadosProcuracaoPJ, 'representantes' | 'assinaturaConjunta'>): string {
  const reps = d.representantes.filter(r => limpa(r.nome))
  if (reps.length === 0) return 'neste ato representada por seu representante legal, [informar representante]'

  const cargos = reps.map(r => limpa(r.cargo).toLowerCase() || CARGO_PADRAO)
  const mesmoCargo = cargos.every(c => c === cargos[0])
  const nomes = reps.map(r => limpa(r.nome))

  if (reps.length === 1) return `neste ato representada por seu ${cargos[0]}, ${nomes[0]}`
  const cargoTxt = mesmoCargo ? `seus ${pluralizarCargo(cargos[0])}` : 'seus representantes legais'
  const conjunta = d.assinaturaConjunta ? ', em conjunto' : ''
  return `neste ato representada por ${cargoTxt}, ${listaComE(nomes)}${conjunta}`
}

/** Final variável: ", especialmente na Ação X, autos nº Y, movido em face de Z" (vazio se nada foi informado). */
export function trechoProcesso(d: Pick<DadosProcuracaoPJ, 'acao' | 'processo' | 'parteContraria'>): string {
  const acao = limpa(d.acao)
  const processo = limpa(d.processo)
  const parte = limpa(d.parteContraria)
  const partes: string[] = []
  if (acao) partes.push(`especialmente na ${acao}`)
  if (processo) partes.push(`autos nº ${processo}`)
  if (parte) partes.push(`movido em face de ${parte}`)
  return partes.length ? `, ${partes.join(', ')}` : ''
}

export function corpoProcuracaoPJ(d: DadosProcuracaoPJ): string {
  return (
    `${limpa(d.razaoSocial)}, pessoa jurídica de direito privado, inscrita no CNPJ sob o nº ${limpa(d.cnpj)}, ` +
    `com sede na ${limpa(d.sede)}, ${trechoRepresentacao(d)}, ` +
    `por este instrumento particular de PROCURAÇÃO, ${OUTORGADOS_MODELO}, ${PODERES_MODELO}${trechoProcesso(d)}.`
  )
}

/** "Goiânia/GO, 1º de dezembro de 2026." (dia 1 com ordinal, como na prática forense). */
export function localDataProcuracao(d: Pick<DadosProcuracaoPJ, 'cidade' | 'uf'>, data: Date = new Date()): string {
  const cidade = limpa(d.cidade) || CIDADE_PADRAO
  const uf = limpa(d.uf).toUpperCase() || UF_PADRAO
  const dia = data.getDate()
  return `${cidade}/${uf}, ${dia === 1 ? '1º' : dia} de ${MESES[data.getMonth()]} de ${data.getFullYear()}.`
}

/** Um bloco de assinatura por representante: razão social e, abaixo, "(nome do representante)". */
export function assinantesProcuracaoPJ(d: Pick<DadosProcuracaoPJ, 'razaoSocial' | 'representantes'>): Assinante[] {
  const reps = d.representantes.filter(r => limpa(r.nome))
  if (reps.length === 0) return [{ nome: limpa(d.razaoSocial), linha2: '(representante)' }]
  return reps.map(r => ({ nome: limpa(d.razaoSocial), linha2: `(${limpa(r.nome)})` }))
}

/** Campos obrigatórios que faltam (a tela impede gerar enquanto houver algum). */
export function camposFaltantesProcuracaoPJ(d: DadosProcuracaoPJ): string[] {
  const falta: string[] = []
  if (!limpa(d.razaoSocial)) falta.push('razão social')
  if (!limpa(d.cnpj)) falta.push('CNPJ')
  if (!limpa(d.sede)) falta.push('endereço da sede')
  if (!d.representantes.some(r => limpa(r.nome))) falta.push('representante')
  return falta
}
