// Consultorias: tipos, rótulos e limites usados também no navegador (sem dependências de servidor).
// Consultoria NÃO é processo: não tem número nem parte contrária. Aqui ficam o pedido, os e-mails recebidos,
// as respostas dadas, os arquivos e as horas gastas, separados por consultoria e por cliente. As horas entram direto no
// relatório de horas do cliente (mesma tabela das Horas), sem item na Agenda.

export const STATUS_CONSULTORIA = ['em_andamento', 'aguardando_cliente', 'concluida', 'arquivada'] as const
export type StatusConsultoria = (typeof STATUS_CONSULTORIA)[number]

export const ROTULO_STATUS: Record<StatusConsultoria, string> = {
  em_andamento:       'Em andamento',
  aguardando_cliente: 'Aguardando cliente',
  concluida:          'Concluída',
  arquivada:          'Arquivada',
}

export const TIPOS_REGISTRO = ['email_recebido', 'resposta_enviada', 'nota'] as const
export type TipoRegistro = (typeof TIPOS_REGISTRO)[number]

export const ROTULO_REGISTRO: Record<TipoRegistro, string> = {
  email_recebido:   'E-mail recebido',
  resposta_enviada: 'Nossa resposta',
  nota:             'Anotação',
}

export const CATEGORIAS_ANEXO = ['email_recebido', 'resposta_enviada', 'outro'] as const
export type CategoriaAnexo = (typeof CATEGORIAS_ANEXO)[number]

export const ROTULO_ANEXO: Record<CategoriaAnexo, string> = {
  email_recebido:   'E-mail recebido',
  resposta_enviada: 'Nossa resposta',
  outro:            'Outro arquivo',
}

export const MAX_BYTES = 50 * 1024 * 1024
export const MAX_TITULO = 160
export const MAX_AREA = 60
export const MAX_DESCRICAO = 5000
export const MAX_ASSUNTO = 200
export const MAX_TEXTO = 60000

export const ehStatus = (v: unknown): v is StatusConsultoria => typeof v === 'string' && (STATUS_CONSULTORIA as readonly string[]).includes(v)
export const ehTipoRegistro = (v: unknown): v is TipoRegistro => typeof v === 'string' && (TIPOS_REGISTRO as readonly string[]).includes(v)
export const ehCategoriaAnexo = (v: unknown): v is CategoriaAnexo => typeof v === 'string' && (CATEGORIAS_ANEXO as readonly string[]).includes(v)

export interface ConsultoriaResumo {
  id: string
  titulo: string
  area: string | null
  status: StatusConsultoria
  cliente_id: string | null
  cliente_nome: string | null
  responsavel_id: string | null
  responsavel_nome: string | null
  data_pedido: string
  atualizado_em: string
  criado_em: string
  registros: number
  anexos: number
  /** Total de horas lançadas na consultoria, em minutos. */
  minutos: number
}

export interface RegistroConsultoria {
  id: string
  tipo: TipoRegistro
  assunto: string | null
  texto: string
  data_ref: string
  autor_id: string | null
  autor_nome: string
  criado_em: string
}

export interface AnexoConsultoria {
  id: string
  categoria: CategoriaAnexo
  nome: string
  tamanho: number | null
  autor_id: string | null
  autor_nome: string
  criado_em: string
}

/** Horas lançadas na consultoria. Nunca leva valor em dinheiro: isso é só dos sócios, na aba Horas. */
export interface HoraConsultoria {
  id: string
  /** AAAA-MM-DD (Brasília) */
  data: string
  minutos: number
  descricao: string
  observacoes: string | null
  cobravel: boolean
  faturado: boolean
  /** Para reabrir a hora no formulário: HH:MM, só quando foi lançada com início e fim. */
  hora_inicio: string | null
  hora_fim: string | null
  autor_id: string | null
  autor_nome: string
}

export interface ConsultoriaCompleta extends Omit<ConsultoriaResumo, 'registros' | 'anexos' | 'minutos'> {
  descricao: string | null
  concluida_em: string | null
  criado_por: string | null
  registros: RegistroConsultoria[]
  anexos: AnexoConsultoria[]
  horas: HoraConsultoria[]
  total_minutos: number
}

/** Quem pode apagar um registro ou anexo: quem o criou, sócio e gerente. */
export function podeApagarItem(item: { autor_id: string | null }, quem: { id: string; role: string }): boolean {
  return quem.role === 'socio' || quem.role === 'gerente' || (!!item.autor_id && item.autor_id === quem.id)
}

/** Papéis que lançam horas no escritório (os mesmos das outras telas de horas; o estagiário lança pelo andamento). Comercial fica de fora. */
export const PAPEIS_QUE_LANCAM_HORAS = ['estagiario', 'administrativo', 'advogado', 'gerente', 'socio'] as const
export const podeLancarHoras = (role: string) => (PAPEIS_QUE_LANCAM_HORAS as readonly string[]).includes(role)

/** 90 vira "1h30", 45 vira "45min", 60 vira "1h". */
export function formatarTempo(minutos: number): string {
  const h = Math.floor(minutos / 60), m = minutos % 60
  if (h === 0) return `${m}min`
  return m === 0 ? `${h}h` : `${h}h${String(m).padStart(2, '0')}`
}

/** Editar ou apagar uma hora lançada: quem lançou, sócio e gerente (a hora já faturada não se apaga). */
export const podeMexerNaHora = (hora: { autor_id: string | null }, quem: { id: string; role: string }) => podeApagarItem(hora, quem)

/** Apagar a consultoria inteira (com tudo dentro) é só de sócio. */
export const podeApagarConsultoria = (role: string) => role === 'socio'
