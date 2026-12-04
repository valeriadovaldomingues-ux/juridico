// Texto dos registros da PLANILHA SEMANAL (título visível no "rosto" do cartão + comentário completo).
// Puro: recebe dados prontos e devolve texto. Nada aqui consulta rede, banco ou credenciais.

import { formatarDataBr, formatarDiaMes, prazoEstimado, type PublicacaoDJEN } from './util'

/** Onde este processo já esteve na PLANILHA DIÁRIA (informativo: o registro semanal sai de qualquer forma). */
export interface PassagemDiaria {
  /** dias (AAAA-MM-DD) em que ficou na diária dentro da semana anterior */
  dias: string[]
  /** coluna em que está agora */
  colunaAtual: string
  /** identificação do cartão anterior no Kanban do PEDV */
  referencia: string
  fonte: 'pedv'
  /** data inferida da criação do cartão (sem registro exato de movimentação) */
  aproximada?: boolean
}

export interface DadosRegistro {
  cnj: string
  publicacoes: PublicacaoDJEN[]
  passagens: PassagemDiaria[]
  semanaAnterior: { inicio: string; fim: string }
  diasUteisPrazo: number
  geradoEm: Date
  /** o registro de movimentações do Kanban cobre a semana anterior inteira (só então "não localizado" é afirmação) */
  verificacaoCompleta: boolean
  /** dia (AAAA-MM-DD) em que o registro de movimentações começou */
  registroDesde?: string | null
}

const unicos = <T,>(xs: T[]) => [...new Set(xs)]

export function tituloRegistro(d: Pick<DadosRegistro, 'cnj' | 'publicacoes' | 'passagens' | 'semanaAnterior' | 'verificacaoCompleta'>): string {
  const ultima = d.publicacoes[d.publicacoes.length - 1]
  const dataPub = formatarDiaMes(ultima.data)
  const extra = d.publicacoes.length > 1 ? ` (+${d.publicacoes.length - 1})` : ''
  const t = d.passagens.length
    ? `⚠️ JÁ PASSOU NA DIÁRIA EM ${unicos(d.passagens.flatMap(p => p.dias.map(formatarDiaMes))).join(', ')} | ATUAL: ${unicos(d.passagens.map(p => p.colunaAtual)).join(', ')} | ${d.cnj} | PUBLICAÇÃO DJEN ${dataPub}${extra}`
    : !d.verificacaoCompleta
      ? `❔ SEM CONFIRMAÇÃO NA DIÁRIA | ${d.cnj} | PUBLICAÇÃO DJEN ${dataPub}${extra} | ${ultima.orgao}`
      : `🆕 NÃO LOCALIZADO NA DIÁRIA (${formatarDiaMes(d.semanaAnterior.inicio)}-${formatarDiaMes(d.semanaAnterior.fim)}) | ${d.cnj} | PUBLICAÇÃO DJEN ${dataPub}${extra} | ${ultima.orgao}`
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
  L.push('', '**Providência sugerida:** não identificada automaticamente — revisar manualmente.', '**Google Agenda:** nenhum evento foi criado nesta etapa.', '', '🔎 **VERIFICAÇÃO NA PLANILHA DIÁRIA**')
  if (d.passagens.length) {
    L.push(`Foi localizado registro anterior deste processo (registros do Kanban do PEDV; as datas de entrada são aproximadas):`)
    d.passagens.forEach((p, i) => {
      if (d.passagens.length > 1) L.push('', `**Registro ${i + 1}:**`)
      L.push(`- Esteve na **PLANILHA DIÁRIA** em: **${p.dias.map(formatarDataBr).join(', ')}**.`, `- Coluna atual do registro anterior: **${p.colunaAtual}**.`, `- Registro anterior: ${p.referencia}${p.aproximada ? ' (data aproximada pela criação do cartão)' : ''}`)
    })
    L.push('', '⚠️ **Mesmo com a passagem anterior pela diária, este registro foi mantido na PLANILHA SEMANAL para informar a publicação encontrada nesta consulta.**')
  } else {
    L.push(d.verificacaoCompleta
      ? `Não foi localizada passagem deste processo pela **PLANILHA DIÁRIA** entre **${formatarDataBr(d.semanaAnterior.inicio)} e ${formatarDataBr(d.semanaAnterior.fim)}**, considerando o registro de movimentações do Kanban.`
      : `⚠️ **Não foi possível confirmar** se este processo passou pela **PLANILHA DIÁRIA** entre ${formatarDataBr(d.semanaAnterior.inicio)} e ${formatarDataBr(d.semanaAnterior.fim)}: o registro exato de movimentações do Kanban só começou${d.registroDesde ? ` em ${formatarDataBr(d.registroDesde)}` : ' depois dessa semana'} e, antes disso, só há aproximação pela data de criação dos cartões. Conferir manualmente.`)
  }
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
