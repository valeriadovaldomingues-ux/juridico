import { decodificarEntidades } from '@/lib/importacao/easyjur-andamentos'
import type { AndamentoOrigem, AndamentoTipo, ProcessoAndamento, UserRole } from '@/types'

export const ANDAMENTO_ORIGENS: AndamentoOrigem[] = ['manual', 'tribunal', 'publicacao', 'sistema', 'aurora']

export const ANDAMENTO_TIPOS: AndamentoTipo[] = [
  'peticao',
  'decisao',
  'despacho',
  'audiencia',
  'prazo',
  'publicacao',
  'juntada',
  'contato_cliente',
  'observacao',
  'documento',
  'outro',
]

export const ANDAMENTO_ORIGEM_LABELS: Record<AndamentoOrigem, string> = {
  manual: 'Manual',
  tribunal: 'Tribunal',
  publicacao: 'Publicação',
  sistema: 'Sistema',
  aurora: 'Aurora',
  importacao: 'Importação',
}

export const ANDAMENTO_TIPO_LABELS: Record<AndamentoTipo, string> = {
  peticao: 'Petição',
  decisao: 'Decisão',
  despacho: 'Despacho',
  audiencia: 'Audiência',
  prazo: 'Prazo',
  publicacao: 'Publicação',
  juntada: 'Juntada',
  contato_cliente: 'Contato com cliente',
  observacao: 'Observação',
  documento: 'Documento',
  outro: 'Outro',
}

export function normalizeAndamentoTipo(value?: string | null): AndamentoTipo {
  const normalized = (value ?? '').trim().toLowerCase()
  return (ANDAMENTO_TIPOS.includes(normalized as AndamentoTipo) ? normalized : 'outro') as AndamentoTipo
}

export function normalizeAndamentoOrigem(value?: string | null): AndamentoOrigem {
  const normalized = (value ?? '').trim().toLowerCase()
  return (ANDAMENTO_ORIGENS.includes(normalized as AndamentoOrigem) ? normalized : 'manual') as AndamentoOrigem
}

// Estagiário lança qualquer tipo de andamento (liberado em 03/12/2026, pedido da Valéria). Excluir continua só do sócio.
export function andamentoTipoPermitidoParaRole(role: UserRole, _tipo: AndamentoTipo) {
  return ['estagiario', 'administrativo', 'advogado', 'gerente', 'socio'].includes(role)
}

function formatDateTimeBR(iso: string) {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return new Intl.DateTimeFormat('pt-BR', {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(date)
}

export function buildAndamentosAuroraContext(andamentos: ProcessoAndamento[]) {
  if (!andamentos.length) {
    return [
      'Andamentos do processo:',
      '- Nenhum andamento registrado.',
      'A análise profunda de conteúdo ainda será implementada em fase posterior.',
    ].join('\n')
  }

  const linhas = andamentos.slice(0, 20).map(andamento => {
    const data = formatDateTimeBR(andamento.data_andamento)
    const tipo = ANDAMENTO_TIPO_LABELS[andamento.tipo] ?? andamento.tipo
    const origem = ANDAMENTO_ORIGEM_LABELS[andamento.origem] ?? andamento.origem
    const responsavel = andamento.responsavel?.nome?.trim() || '—'
    const criadoPor = andamento.criado_por_profile?.nome?.trim() || '—'
    const descricao = andamento.descricao?.trim()
    return [
      `- ${data} | ${tipo} | ${andamento.titulo}`,
      `  Origem: ${origem}`,
      `  Responsável: ${responsavel}`,
      `  Criado por: ${criadoPor}`,
      descricao ? `  Descrição: ${descricao}` : null,
    ].filter(Boolean).join('\n')
  })

  return [
    'Andamentos do processo:',
    ...linhas,
    'A análise profunda de conteúdo ainda será implementada em fase posterior.',
  ].join('\n')
}

/**
 * Quem pode EDITAR um andamento: sócio, advogado, gerente e estagiário, qualquer um (estagiário liberado em 17/11/2026,
 * decisão da Valéria). Criar andamento do estagiário continua só observação; excluir segue podeExcluirAndamento.
 */
export function podeEditarAndamento(role: UserRole, _andamento?: { tipo: string }, _novoTipo?: string) {
  return role === 'socio' || role === 'advogado' || role === 'gerente' || role === 'estagiario'
}

/** Excluir (22/12/2026): quem edita também exclui; andamento com ata de audiência, só o sócio. */
export function podeExcluirAndamento(role: UserRole, temAta: boolean) {
  return temAta ? role === 'socio' : podeEditarAndamento(role)
}

/**
 * Data do andamento para exibir. Os importados guardam só o dia (meia-noite UTC): mostrar a hora
 * em Brasília apontaria o dia anterior, então eles aparecem só com o dia, em UTC.
 */
export function formatarDataAndamento(andamento: { data_andamento: string; origem: AndamentoOrigem }) {
  const date = new Date(andamento.data_andamento)
  if (Number.isNaN(date.getTime())) return '—'
  if (andamento.origem === 'importacao') {
    return new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeZone: 'UTC' }).format(date)
  }
  return new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'America/Sao_Paulo' })
    .format(date)
    .replace(',', '')
}

/** Texto para exibir: nos importados do EasyJur entende entidades HTML (ex.: N&AtildeO); os demais ficam como foram digitados. O texto gravado não muda. */
export function textoDoAndamento(texto: string | null | undefined, origem?: AndamentoOrigem) {
  if (!texto) return ''
  return origem === 'importacao' ? decodificarEntidades(texto) : texto
}
