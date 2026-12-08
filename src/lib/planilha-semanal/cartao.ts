// Texto dos registros da PLANILHA SEMANAL (título visível no "rosto" do cartão + comentário completo).
// Puro: recebe dados prontos e devolve texto. Nada aqui consulta rede, banco ou credenciais.

import { formatarDataBr, formatarDiaMes, prazoEstimado, somarDias, type PublicacaoDJEN } from './util'

/** Um cartão da PLANILHA DIÁRIA deste processo (informativo: o registro semanal sai de qualquer forma). */
export interface PassagemDiaria {
  /** data de disponibilização que o cartão tratou (AAAA-MM-DD); null = o cartão não diz */
  publicacao: string | null
  /** dia em que o cartão entrou na diária */
  entrada: string
  /** coluna em que está agora */
  colunaAtual: string
  /** identificação do cartão anterior */
  referencia: string
}

export interface DadosRegistro {
  cnj: string
  publicacoes: PublicacaoDJEN[]
  passagens: PassagemDiaria[]
  diasUteisPrazo: number
  geradoEm: Date
  /** todo o histórico foi lido (só então "não localizado" é afirmação) */
  verificacaoCompleta: boolean
}

const unicos = <T,>(xs: T[]) => [...new Set(xs)]
const DIAS_PARA_CONFERIR = 7

type Situacao = { data: string; tipo: 'passou' | 'conferir' | 'nao' | 'desconhecida'; cartoes: PassagemDiaria[] }

/** Para cada data de publicação: há cartão da diária dessa data? Cartão sem data aberto logo depois só levanta dúvida. */
function situacoes(d: Pick<DadosRegistro, 'publicacoes' | 'passagens' | 'verificacaoCompleta'>): Situacao[] {
  return unicos(d.publicacoes.map(p => p.data)).sort().map(data => {
    const exatos = d.passagens.filter(p => p.publicacao === data)
    if (exatos.length) return { data, tipo: 'passou', cartoes: exatos }
    const limite = somarDias(data, DIAS_PARA_CONFERIR)
    const semData = d.passagens.filter(p => !p.publicacao && p.entrada >= data && p.entrada <= limite)
    if (semData.length) return { data, tipo: 'conferir', cartoes: semData }
    return { data, tipo: d.verificacaoCompleta ? 'nao' : 'desconhecida', cartoes: [] }
  })
}

export function tituloRegistro(d: Pick<DadosRegistro, 'cnj' | 'publicacoes' | 'passagens' | 'verificacaoCompleta'>): string {
  const todas = situacoes(d)
  const orgao = d.publicacoes[d.publicacoes.length - 1].orgao
  const datas = (xs: Situacao[]) => xs.map(x => formatarDiaMes(x.data)).join(', ')
  const faltando = todas.filter(x => x.tipo === 'nao')
  const duvida = todas.filter(x => x.tipo === 'conferir' || x.tipo === 'desconhecida')
  let t: string
  if (faltando.length) t = `🆕 NÃO LOCALIZADO NA DIÁRIA | ${d.cnj} | PUBLICAÇÃO DJEN ${datas(faltando)} | ${orgao}`
  else if (duvida.length) t = `❔ SEM CONFIRMAÇÃO NA DIÁRIA | ${d.cnj} | PUBLICAÇÃO DJEN ${datas(duvida)} | ${orgao}`
  else {
    const cartoes = todas.flatMap(x => x.cartoes)
    t = `⚠️ JÁ PASSOU NA DIÁRIA EM ${unicos(cartoes.map(c => c.entrada)).sort().map(formatarDiaMes).join(', ')} | ATUAL: ${unicos(cartoes.map(c => c.colunaAtual)).join(', ')} | ${d.cnj} | PUBLICAÇÃO DJEN ${datas(todas)}`
  }
  return t.slice(0, 500)
}

export function comentarioRegistro(d: DadosRegistro): string {
  const L: string[] = [
    '📌 **PUBLICAÇÃO LOCALIZADA NA CONSULTA SEMANAL**',
    '',
    '**Motivo deste registro:** a rotina semanal encontrou publicação deste processo no DJEN no período analisado.',
    '',
    `**Processo:** ${d.cnj}`,
    `**Publicações novas reunidas neste registro:** ${d.publicacoes.length}`,
  ]
  d.publicacoes.forEach((p, i) => {
    if (d.publicacoes.length > 1) L.push('', `### Publicação ${i + 1}`)
    L.push(
      '',
      `**Data de disponibilização no DJEN:** ${formatarDataBr(p.data)}`,
      `**Tipo de publicação:** ${p.tipo}`,
      `**Órgão judicial:** ${p.orgao}`,
      `**Prazo estimado pela rotina (${d.diasUteisPrazo} dias úteis):** ${formatarDataBr(prazoEstimado(p.data, d.diasUteisPrazo))}`,
      '⚠️ _Data estimada automaticamente (considera fins de semana e feriados nacionais). Deve ser conferida por uma pessoa antes de qualquer providência._',
      `**Documento no DJEN:** ${p.link}`,
    )
  })
  L.push('', '**Providência sugerida:** não identificada automaticamente — revisar manualmente.', '**Google Agenda:** nenhum evento foi criado nesta etapa.', '', '🔎 **VERIFICAÇÃO NA PLANILHA DIÁRIA** (mesmo processo e mesma data de publicação)')
  const todas = situacoes(d)
  const descrever = (c: PassagemDiaria) => `  - entrou em **${formatarDataBr(c.entrada)}**, hoje em **${c.colunaAtual}**: ${c.referencia}`
  for (const s of todas) {
    const quando = `- Publicação de ${formatarDataBr(s.data)}:`
    if (s.tipo === 'passou') L.push(`${quando} **passou pela diária**.`, ...s.cartoes.map(descrever))
    else if (s.tipo === 'conferir') L.push(`${quando} **conferir** — há cartão deste processo, aberto depois da publicação e sem data de publicação (pode ser o da diária, renomeado).`, ...s.cartoes.map(descrever))
    else if (s.tipo === 'nao') L.push(`${quando} **não localizada** na diária.`)
    else L.push(`${quando} **não foi possível confirmar** (parte do histórico não pôde ser lida). Conferir manualmente.`)
  }
  if (todas.some(s => s.tipo === 'passou')) L.push('', '⚠️ **Mesmo com a passagem anterior pela diária, este registro foi mantido na PLANILHA SEMANAL para informar a publicação encontrada nesta consulta.**')
  L.push('', `_Gerado automaticamente em ${d.geradoEm.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' })}._`)
  return L.join('\n')
}

export const tituloFalha = (cnj: string, dataLista: string) => `🚨 CONSULTA NÃO CONCLUÍDA | ${cnj} | DJEN | ${formatarDataBr(dataLista)}`

export function comentarioFalha(f: { cnj: string; erro: string; tentativas: number; dataLista: string; geradoEm: Date }): string {
  return [
    '🚨 **FALHA NA CONSULTA AUTOMÁTICA DO DJEN**',
    '',
    '**Atenção:** não foi possível confirmar se existe publicação para este processo.',
    `**Processo:** ${f.cnj}`,
    `**Data da execução:** ${formatarDataBr(f.dataLista)} (consulta feita em ${f.geradoEm.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' })})`,
    `**Tentativas realizadas:** ${f.tentativas}`,
    `**Motivo resumido:** ${f.erro || 'não informado'}`,
    '',
    '**Consulta inconclusiva não significa ausência de publicação.**',
    'O processo deve ser consultado novamente (manualmente ou na próxima rodada).',
    '**Google Agenda:** nenhum evento foi criado.',
  ].join('\n')
}

/** Marcadores gravados na descrição para reconhecer registros equivalentes sem depender do título. */
export const marcadorPublicacoes = (ids: string[]) => `AUTOMACAO_PUBLICACOES=${[...ids].sort().join(',')}`
export const marcadorFalha = (cnjDigitos: string, dataLista: string) => `AUTOMACAO_FALHA=${dataLista}:${cnjDigitos}`

export function idsDoMarcador(descricao: string | null | undefined): string[] {
  const m = /AUTOMACAO_PUBLICACOES=([^\r\n]+)/.exec(descricao ?? '')
  return m ? m[1].split(',').map(s => s.trim()).filter(Boolean) : []
}
