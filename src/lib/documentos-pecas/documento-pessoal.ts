// Extração de dados de documentos pessoais (RG, CNH, comprovante de residência, certidão de casamento) para a
// procuração de pessoa física. A IA só LÊ e organiza; a redação final é do modelo oficial (procuracao-pf.ts) e o
// advogado confere tudo na tela antes de gerar. Lógica pura (prompt + normalização), testável sem chamar a IA.

import { formatarDocumento, validarCpf } from '@/lib/monitoramento-clientes/documento'

export const PROMPT_DOCUMENTO_PESSOAL = `Você é assistente de um escritório de advocacia. Leia o(s) documento(s) anexo(s) — RG, CNH, certidão de casamento ou nascimento, comprovante de residência — e extraia SOMENTE os dados necessários para qualificar uma pessoa física numa procuração.

Regras:
- Use SOMENTE o que está escrito nos documentos. Não invente nem complete de memória. Se um dado não aparecer, use null e explique em "alertas".
- Extraia apenas os campos do formato abaixo. Ignore todo o resto (filiação, foto, biometria, número de registro, naturalidade, etc.).
- "nome": nome completo da pessoa, como escrito (se houver nome de casada/solteira divergente entre documentos, use o mais recente e avise em "alertas").
- "cpf": só se constar (RG novo e CNH trazem CPF).
- "rg": número do documento de identidade com o órgão emissor e a UF, quando constarem (ex.: "MG-12.345.678 SSP/MG"). Se o documento for apenas a CNH e ela trouxer "DOC. IDENTIDADE", use esse dado; não use o número de registro da CNH como RG.
- "nacionalidade": em minúsculas, como "brasileiro(a)"; só se o documento disser (a CNH e o RG normalmente não dizem; certidões sim). Caso contrário null.
- "estadoCivil": "solteiro(a)", "casado(a)", "divorciado(a)", "viúvo(a)", "separado(a)" ou "em união estável"; só se um documento disser (certidão de casamento ou RG antigo). Caso contrário null. Atenção: certidão de casamento antiga pode estar desatualizada; avise em "alertas" quando for a única fonte.
- "profissao": só se constar em algum documento. Caso contrário null.
- "endereco": residência completa em uma linha, "Rua X, nº 10, apto 201, bairro Y, Cidade/UF, CEP 00000-000", usando só o que existir, preferindo o comprovante de residência mais recente. Separe também "cidade" e "uf" (sigla com 2 letras).
- "documentos": lista com o tipo de cada documento lido (ex.: "RG", "CNH", "Comprovante de residência (conta de luz, 10/2026)").
- "alertas": avisos curtos: documento ilegível ou cortado, comprovante de residência antigo (mais de 3 meses) ou em nome de terceiro, documento vencido, dados divergentes entre documentos, documento que não parece ser pessoal, etc.

Formato (todos os campos presentes; use null quando não souber):
{"nome": string|null, "cpf": string|null, "rg": string|null, "nacionalidade": string|null, "estadoCivil": string|null, "profissao": string|null, "endereco": string|null, "cidade": string|null, "uf": string|null, "documentos": string[], "alertas": string[]}`

export interface ExtracaoDocumentoPessoal {
  nome: string
  cpf: string
  rg: string
  nacionalidade: string
  estadoCivil: string
  profissao: string
  endereco: string
  cidade: string
  uf: string
  documentos: string[]
  alertas: string[]
  /** campos que a IA não encontrou (a tela destaca para preenchimento manual) */
  camposAusentes: string[]
}

const texto = (v: unknown): string => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '')
const lista = (v: unknown): string[] => (Array.isArray(v) ? v.map(texto).filter(Boolean) : [])

/** Converte a resposta bruta da IA em dados seguros: tipos corrigidos, CPF validado, avisos acrescentados. */
export function normalizarExtracaoDocumentoPessoal(bruto: unknown): ExtracaoDocumentoPessoal {
  const b = (bruto && typeof bruto === 'object' ? bruto : {}) as Record<string, unknown>
  const alertas = lista(b.alertas)

  const cpfLido = texto(b.cpf)
  let cpf = ''
  if (cpfLido) {
    if (validarCpf(cpfLido)) cpf = formatarDocumento(cpfLido)
    else {
      cpf = cpfLido
      alertas.push(`O CPF lido (${cpfLido}) não passou na validação dos dígitos verificadores. Confira com o documento antes de gerar.`)
    }
  }

  const e: ExtracaoDocumentoPessoal = {
    nome: texto(b.nome),
    cpf,
    rg: texto(b.rg),
    nacionalidade: texto(b.nacionalidade).toLowerCase(),
    estadoCivil: texto(b.estadoCivil).toLowerCase(),
    profissao: texto(b.profissao).toLowerCase(),
    endereco: texto(b.endereco),
    cidade: texto(b.cidade),
    uf: texto(b.uf).toUpperCase().slice(0, 2),
    documentos: lista(b.documentos),
    alertas,
    camposAusentes: [],
  }

  if (!e.nome) e.camposAusentes.push('nome')
  if (!e.cpf) e.camposAusentes.push('CPF')
  if (!e.rg) e.camposAusentes.push('RG')
  if (!e.nacionalidade) e.camposAusentes.push('nacionalidade')
  if (!e.estadoCivil) e.camposAusentes.push('estado civil')
  if (!e.endereco) e.camposAusentes.push('endereço')
  return e
}
