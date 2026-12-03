// Extração de dados de contrato social (e alterações) para a procuração de pessoa jurídica.
// A IA só LÊ e organiza; a redação final é do modelo oficial (procuracao-pj.ts) e o advogado confere tudo
// na tela antes de gerar. Lógica pura (prompt + normalização), testável sem chamar a IA.

import { formatarDocumento, validarCnpj } from '@/lib/monitoramento-clientes/documento'
import type { RepresentanteProcuracao } from './procuracao-pj'

export const PROMPT_CONTRATO_SOCIAL = `Você é assistente de um escritório de advocacia. Leia o(s) documento(s) anexo(s) — contrato social, alterações contratuais, consolidação, estatuto ou cartão CNPJ — e extraia os dados para preencher uma procuração de pessoa jurídica.

Regras:
- Use SOMENTE o que está escrito nos documentos. Não invente nem complete de memória. Se um dado não aparecer, use null e explique em "alertas".
- Se houver contrato original e alterações, vale o que for mais recente (sede, nome empresarial, administração). Avise em "alertas" quando houver mais de um documento ou quando dados mudarem entre eles.
- "razaoSocial": nome empresarial completo, como escrito (com "LTDA", "S/A" etc.).
- "cnpj": só se constar no documento (contratos antigos podem não ter).
- "endereco": sede completa em uma linha, no formato "Rua X, nº 10, Quadra 5, Lote 2, Setor Y, Cidade/UF, CEP 00000-000", usando só o que existir. Separe também "cidade" e "uf" (sigla com 2 letras).
- "pessoas": TODOS os sócios e administradores citados, cada um com "nome" completo, "cargo" (ex.: "sócio", "administrador", "sócio-administrador", "diretor") e "administra" (true se o documento lhe dá poderes de administração/representação da empresa; false se é apenas sócio).
- "formaDeRepresentacao": "isoladamente" se qualquer administrador pode representar sozinho; "conjuntamente" se exige assinatura de dois ou mais; null se o documento não disser.
- "clausulaRepresentacao": copie, entre aspas simples e sem alterar, o trecho curto do documento que trata da administração/representação (máximo 400 caracteres), para o advogado conferir. null se não houver.
- "documentos": lista com o tipo e a data de cada documento lido (ex.: "Contrato social, 12/03/2015", "Alteração contratual, 05/08/2021").
- "alertas": lista de avisos curtos: documento ilegível, ausência de CNPJ, administração em ata ou procuração não anexada, dados contraditórios, documento que não parece ser contrato social, etc.

Formato (todos os campos presentes; use null quando não souber):
{"razaoSocial": string|null, "cnpj": string|null, "endereco": string|null, "cidade": string|null, "uf": string|null, "pessoas": [{"nome": string, "cargo": string|null, "administra": boolean}], "formaDeRepresentacao": "isoladamente"|"conjuntamente"|null, "clausulaRepresentacao": string|null, "documentos": string[], "alertas": string[]}`

export interface PessoaExtraida extends RepresentanteProcuracao {
  /** tem poderes de administração/representação segundo o documento */
  administra: boolean
}

export interface ExtracaoContratoSocial {
  razaoSocial: string
  cnpj: string
  sede: string
  cidade: string
  uf: string
  pessoas: PessoaExtraida[]
  formaDeRepresentacao: 'isoladamente' | 'conjuntamente' | null
  clausulaRepresentacao: string
  documentos: string[]
  alertas: string[]
  /** campos que a IA não encontrou (a tela destaca para preenchimento manual) */
  camposAusentes: string[]
}

const texto = (v: unknown): string => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '')
const lista = (v: unknown): string[] => (Array.isArray(v) ? v.map(texto).filter(Boolean) : [])

/** Converte a resposta bruta da IA em dados seguros: tipos corrigidos, CNPJ validado, avisos acrescentados. */
export function normalizarExtracaoContratoSocial(bruto: unknown): ExtracaoContratoSocial {
  const b = (bruto && typeof bruto === 'object' ? bruto : {}) as Record<string, unknown>
  const alertas = lista(b.alertas)

  const cnpjLido = texto(b.cnpj)
  let cnpj = ''
  if (cnpjLido) {
    if (validarCnpj(cnpjLido)) cnpj = formatarDocumento(cnpjLido)
    else {
      cnpj = cnpjLido
      alertas.push(`O CNPJ lido (${cnpjLido}) não passou na validação dos dígitos verificadores. Confira com o documento antes de gerar.`)
    }
  }

  const pessoas: PessoaExtraida[] = (Array.isArray(b.pessoas) ? b.pessoas : [])
    .map(p => {
      const o = (p && typeof p === 'object' ? p : {}) as Record<string, unknown>
      return { nome: texto(o.nome), cargo: texto(o.cargo).toLowerCase() || undefined, administra: o.administra === true }
    })
    .filter(p => p.nome)

  const forma = b.formaDeRepresentacao === 'isoladamente' || b.formaDeRepresentacao === 'conjuntamente' ? b.formaDeRepresentacao : null
  const uf = texto(b.uf).toUpperCase().slice(0, 2)

  const extracao: ExtracaoContratoSocial = {
    razaoSocial: texto(b.razaoSocial),
    cnpj,
    sede: texto(b.endereco),
    cidade: texto(b.cidade),
    uf,
    pessoas,
    formaDeRepresentacao: forma,
    clausulaRepresentacao: texto(b.clausulaRepresentacao),
    documentos: lista(b.documentos),
    alertas,
    camposAusentes: [],
  }

  if (!extracao.razaoSocial) extracao.camposAusentes.push('razão social')
  if (!extracao.cnpj) extracao.camposAusentes.push('CNPJ')
  if (!extracao.sede) extracao.camposAusentes.push('endereço da sede')
  if (!pessoas.some(p => p.administra)) extracao.camposAusentes.push('administrador')
  if (!forma) alertas.push('O documento não deixou claro se a empresa é representada por um administrador isoladamente ou em conjunto.')
  return extracao
}

/** Quem deve vir marcado como signatário por padrão: os administradores (ou ninguém, se não houver). */
export function signatariosSugeridos(pessoas: PessoaExtraida[]): PessoaExtraida[] {
  return pessoas.filter(p => p.administra)
}
