import { STATUS_FORA_DO_ACOMPANHAMENTO } from '@/lib/processo-status'
import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { apiGuard } from '@/lib/auth/api-guard'
import { TIPO_TEM_PRAZO } from '@/app/(dashboard)/agenda/agenda-types'
import type { UserRole } from '@/types'

const ALLOWED: UserRole[] = ['advogado', 'gerente', 'socio']
const FINANCEIRO_ROLES: UserRole[] = ['socio']

/** Tipos da Agenda que são trabalho feito para o cliente (fora prazo/audiência, tarefa interna e compromissos pessoais). */
const TIPOS_ATIVIDADE = [
  'consultoria', 'reuniao', 'atendimento', 'ligacao', 'diligencia', 'auditoria',
  'pericia', 'sessao_julgamento', 'solicitar_demanda', 'viagem', 'eventos_e_cursos', 'evento', 'outros',
] as const

export interface RelatorioClienteData {
  cliente: {
    id:                  string
    nome:                string
    nome_fantasia:       string | null
    cpf_cnpj:            string | null
    cnpj_raiz:           string | null
    tipo_pessoa:         string
    tipo_contato:        string
    socio_representante: string | null
    email:               string | null
    telefone:            string | null
    responsavel:         { id: string; nome: string } | null
  }
  processos: Array<{
    id:                      string
    numero_processo:         string | null
    titulo:                  string
    area_direito:            string
    status:                  string
    tribunal:                string | null
    data_distribuicao:       string | null
    valor_causa:             number | null
    advogado_responsavel_id: string | null
    advogado:                { nome: string } | null
    partes:                  Array<{ pessoa_nome: string; tipo_parte: string }>
  }>
  prazos: Array<{
    id:          string
    titulo:      string
    tipo:        string
    status:      string
    data_inicio: string
    prazo_final: string | null
    prioridade:  string
    processo_id: string | null
  }>
  /** Trabalho do cliente na Agenda além de prazo e audiência: consultoria, reunião, atendimento, ligação etc. */
  atividades: Array<{
    id:          string
    titulo:      string
    tipo:        string
    status:      string
    data_inicio: string
    descricao:   string | null
    responsavel: string | null
    processo_id: string | null
    /** Nenhuma hora lançada para este trabalho: precisa lançar para entrar na conta. */
    sem_horas:   boolean
  }>
  /** Horas lançadas para o cliente (com ou sem processo). Sem valores em dinheiro. */
  horas: {
    total_minutos: number
    itens: Array<{
      id:             string
      /** Hora lançada pela Agenda; vazio quando foi lançada direto na consultoria. */
      agenda_item_id: string | null
      /** Consultoria (área Consultorias) em que a hora foi lançada, quando for o caso. */
      consultoria_id: string | null
      processo_id:    string | null
      data:           string
      descricao:      string
      minutos:        number
      cobravel:       boolean
    }>
  }
  tarefas: Array<{
    id:         string
    titulo:     string
    status:     string
    tipo:       string | null
    created_at: string
  }>
  publicacoes: Array<{
    id:              string
    numero_processo: string | null
    tribunal:        string | null
    data_publicacao: string | null
    tipo_publicacao: string
    status:          string
  }>
  financeiro: {
    receita_paga:   number
    despesa_paga:   number
    a_receber:      number
    vencidos:       number
  } | null
  documentos_count: number
  resumo: {
    total_processos:  number
    ativos:           number
    prazos_vencidos:  number
    prazos_proximos:  number
    tarefas_abertas:  number
    pub_nao_tratadas: number
  }
}

/**
 * GET /api/relatorios/cliente?cliente_id=...&periodo=...&status=...&area_direito=...&responsavel_id=...
 *
 * Retorna dados completos de um cliente para composição de relatório.
 */
export async function GET(req: NextRequest) {
  const auth = await apiGuard(ALLOWED)
  if (auth instanceof NextResponse) return auth

  const { searchParams } = req.nextUrl
  const cliente_id    = searchParams.get('cliente_id')
  const periodo       = searchParams.get('periodo') ?? 'todos'
  const statusFiltro  = searchParams.get('status') ?? ''
  const areaFiltro    = searchParams.get('area_direito') ?? ''
  const respFiltro    = searchParams.get('responsavel_id') ?? ''

  if (!cliente_id) {
    return NextResponse.json({ error: 'Parâmetro cliente_id é obrigatório' }, { status: 400 })
  }

  const supabase = await createClient()
  const hoje     = new Date().toISOString().slice(0, 10)
  const dataCorte = periodoParaData(periodo)

  // ── 1. Cliente ────────────────────────────────────────────────────────────
  const { data: cliente, error: clienteErr } = await supabase
    .from('clientes')
    .select('id, nome, nome_fantasia, cpf_cnpj, cnpj_raiz, tipo_pessoa, tipo_contato, socio_representante, email, telefone, responsavel:profiles!responsavel_id(id, nome)')
    .eq('id', cliente_id)
    .single()

  if (clienteErr || !cliente) {
    return NextResponse.json({ error: 'Cliente não encontrado' }, { status: 404 })
  }

  // ── 2. Processos ──────────────────────────────────────────────────────────
  let processosQuery = supabase
    .from('processos')
    .select(`
      id, numero_processo, titulo, area_direito, status, tribunal,
      data_distribuicao, valor_causa, advogado_responsavel_id,
      advogado:profiles!advogado_responsavel_id(nome),
      partes:partes_processo(pessoa_nome, tipo_parte)
    `)
    .eq('cliente_id', cliente_id)
    .order('created_at', { ascending: false })

  // Sem escolher a situação, o relatório só traz o que está em andamento: arquivado, baixado (encerrado) e substabelecido ficam de fora.
  if (statusFiltro)   processosQuery = processosQuery.eq('status', statusFiltro)
  else                for (const fora of STATUS_FORA_DO_ACOMPANHAMENTO) processosQuery = processosQuery.neq('status', fora)
  if (areaFiltro)     processosQuery = processosQuery.eq('area_direito', areaFiltro)
  if (respFiltro)     processosQuery = processosQuery.eq('advogado_responsavel_id', respFiltro)
  if (dataCorte)      processosQuery = processosQuery.gte('created_at', dataCorte)

  const { data: processos } = await processosQuery
  const processosData = (processos ?? []) as unknown as RelatorioClienteData['processos']
  const processoIds   = processosData.map(p => p.id)
  const numeros       = processosData.map(p => p.numero_processo).filter(Boolean) as string[]

  // ── 3. Prazos / Audiências (agenda_items) ─────────────────────────────────
  let prazosData: RelatorioClienteData['prazos'] = []
  if (processoIds.length > 0) {
    const { data: prazos } = await supabase
      .from('agenda_items')
      .select('id, titulo, tipo, status, data_inicio, prazo_final, prioridade, processo_id')
      .in('tipo', Array.from(TIPO_TEM_PRAZO))
      .in('processo_id', processoIds)
      .order('prazo_final', { ascending: true })
    prazosData = (prazos ?? []) as RelatorioClienteData['prazos']
  }

  // ── 3b. Outros trabalhos da Agenda (consultoria, reunião, atendimento…) ───────
  // Consultoria não é processo: entra pelo cliente. Prazo e audiência já têm seção própria, e compromisso
  // particular/privado nunca vai para o relatório.
  const filtroCliente = processoIds.length > 0
    ? `cliente_id.eq.${cliente_id},processo_id.in.(${processoIds.join(',')})`
    : `cliente_id.eq.${cliente_id}`
  let atividadesQuery = supabase
    .from('agenda_items')
    .select('id, titulo, tipo, status, data_inicio, descricao, responsavel, processo_id')
    .in('tipo', [...TIPOS_ATIVIDADE])
    .or(filtroCliente)
    .neq('status', 'cancelado')
    .order('data_inicio', { ascending: false })
  if (dataCorte) atividadesQuery = atividadesQuery.gte('data_inicio', dataCorte.slice(0, 10))
  const { data: atividades } = await atividadesQuery
  const atividadesData = (atividades ?? []) as RelatorioClienteData['atividades']

  // ── 3c. Horas lançadas para o cliente (com ou sem processo) ────────────────────
  let horasQuery = supabase
    .from('agenda_time_entries')
    .select('id, agenda_item_id, consultoria_id, processo_id, inicio_em, descricao_atividade, usa_duracao_manual, duracao_manual_minutos, duracao_calculada_minutos, cobravel')
    .eq('cliente_id', cliente_id)
    .order('inicio_em', { ascending: false })
  if (dataCorte) horasQuery = horasQuery.gte('inicio_em', dataCorte)
  const { data: horasBrutas } = await horasQuery
  const horasItens = ((horasBrutas ?? []) as Array<Record<string, unknown>>).map(h => ({
    id:             String(h.id),
    agenda_item_id: (h.agenda_item_id as string | null) ?? null,
    consultoria_id: (h.consultoria_id as string | null) ?? null,
    processo_id:    (h.processo_id as string | null) ?? null,
    data:           String(h.inicio_em).slice(0, 10),
    descricao:      String(h.descricao_atividade ?? ''),
    minutos:        Number((h.usa_duracao_manual ? h.duracao_manual_minutos : h.duracao_calculada_minutos) ?? 0),
    cobravel:       Boolean(h.cobravel),
  }))
  const comHoras = new Set(horasItens.flatMap(h => [h.agenda_item_id, h.consultoria_id]).filter((v): v is string => !!v))

  // As consultorias da área Consultorias (pedido, e-mails, horas) também são trabalho do cliente: entram na mesma lista.
  let consultoriasQuery = supabase
    .from('consultorias')
    .select('id, titulo, status, data_pedido, descricao, responsavel_id')
    .eq('cliente_id', cliente_id)
    .neq('status', 'arquivada')
    .order('data_pedido', { ascending: false })
  if (dataCorte) consultoriasQuery = consultoriasQuery.gte('data_pedido', dataCorte.slice(0, 10))
  const { data: consultoriasBrutas } = await consultoriasQuery
  const consultoriasLista = (consultoriasBrutas ?? []) as Array<{ id: string; titulo: string; status: string; data_pedido: string; descricao: string | null; responsavel_id: string | null }>
  const idsResp = [...new Set(consultoriasLista.map(c => c.responsavel_id).filter((v): v is string => !!v))]
  const nomesResp = new Map<string, string>()
  if (idsResp.length > 0) {
    const { data: pessoas } = await supabase.from('profiles').select('id, nome').in('id', idsResp)
    for (const p of (pessoas ?? []) as Array<{ id: string; nome: string }>) nomesResp.set(p.id, p.nome)
  }
  const consultoriasComoAtividade: RelatorioClienteData['atividades'] = consultoriasLista.map(c => ({
    id: c.id, titulo: c.titulo, tipo: 'consultoria', status: c.status === 'concluida' ? 'concluido' : 'pendente',
    data_inicio: c.data_pedido, descricao: c.descricao, responsavel: (c.responsavel_id && nomesResp.get(c.responsavel_id)) || null,
    processo_id: null, sem_horas: false,
  }))

  const atividadesComHoras = [...atividadesData, ...consultoriasComoAtividade]
    .map(a => ({ ...a, sem_horas: !comHoras.has(a.id) }))
    .sort((a, b) => b.data_inicio.localeCompare(a.data_inicio))

  // ── 4. Tarefas Kanban ─────────────────────────────────────────────────────
  let tarefasData: RelatorioClienteData['tarefas'] = []
  if (processoIds.length > 0) {
    const { data: tarefas } = await supabase
      .from('kanban_tasks')
      .select('id, titulo, status, tipo, created_at')
      .eq('arquivado', false)
      .in('processo_id', processoIds)
      .order('created_at', { ascending: false })
      .limit(100)
    tarefasData = (tarefas ?? []) as RelatorioClienteData['tarefas']
  }

  // ── 5. Publicações ────────────────────────────────────────────────────────
  let pubData: RelatorioClienteData['publicacoes'] = []
  if (processoIds.length > 0 || numeros.length > 0) {
    let pubQuery = supabase
      .from('publicacoes')
      .select('id, numero_processo, tribunal, data_publicacao, tipo_publicacao, status')
      .order('data_publicacao', { ascending: false })
      .limit(50)

    if (processoIds.length > 0) {
      pubQuery = pubQuery.in('processo_id', processoIds)
    } else if (numeros.length > 0) {
      pubQuery = pubQuery.in('numero_processo', numeros)
    }

    const { data: pubs } = await pubQuery
    pubData = (pubs ?? []) as RelatorioClienteData['publicacoes']
  }

  // ── 6. Financeiro (só sócio) ─────────────────────────────────────
  let financeiro: RelatorioClienteData['financeiro'] = null
  if (FINANCEIRO_ROLES.includes(auth.role)) {
    const { data: lanc } = await supabase
      .from('financeiro_lancamentos')
      .select('tipo, valor, status')
      .eq('cliente_id', cliente_id)
      .neq('status', 'cancelado')

    if (lanc) {
      financeiro = {
        receita_paga: lanc.filter(l => l.tipo === 'receita' && l.status === 'pago').reduce((s, l) => s + l.valor, 0),
        despesa_paga: lanc.filter(l => l.tipo === 'despesa' && l.status === 'pago').reduce((s, l) => s + l.valor, 0),
        a_receber:    lanc.filter(l => l.tipo === 'receita' && l.status === 'pendente').reduce((s, l) => s + l.valor, 0),
        vencidos:     lanc.filter(l => l.status === 'vencido').reduce((s, l) => s + l.valor, 0),
      }
    }
  }

  // ── 7. Contagem de documentos ────────────────────────────────────────────
  const docFilters = [
    supabase.from('documentos').select('id', { count: 'exact', head: true }).eq('cliente_id', cliente_id),
  ]
  if (processoIds.length > 0) {
    docFilters.push(
      supabase.from('documentos').select('id', { count: 'exact', head: true }).in('processo_id', processoIds)
    )
  }
  const docCounts = await Promise.all(docFilters)
  const documentos_count = docCounts.reduce((s, r) => s + (r.count ?? 0), 0)

  // ── Resumo ────────────────────────────────────────────────────────────────
  const prazosVencidos  = prazosData.filter(p => p.status === 'pendente' && (p.prazo_final ?? p.data_inicio) < hoje)
  const prazosProximos  = prazosData.filter(p => p.status === 'pendente' && (p.prazo_final ?? p.data_inicio) >= hoje)
  const tarefasAbertas  = tarefasData.filter(t => t.status !== 'concluido')
  const pubNaoTratadas  = pubData.filter(p => p.status === 'nao_tratada')

  const resp: RelatorioClienteData = {
    cliente:          cliente as unknown as RelatorioClienteData['cliente'],
    processos:        processosData,
    prazos:           prazosData,
    atividades:       atividadesComHoras,
    horas:            { total_minutos: horasItens.reduce((t, h) => t + h.minutos, 0), itens: horasItens },
    tarefas:          tarefasData,
    publicacoes:      pubData,
    financeiro,
    documentos_count,
    resumo: {
      total_processos:  processosData.length,
      ativos:           processosData.filter(p => p.status === 'ativo').length,
      prazos_vencidos:  prazosVencidos.length,
      prazos_proximos:  prazosProximos.length,
      tarefas_abertas:  tarefasAbertas.length,
      pub_nao_tratadas: pubNaoTratadas.length,
    },
  }

  return NextResponse.json(resp)
}

// ── Helper ────────────────────────────────────────────────────────────────────

function periodoParaData(periodo: string): string | null {
  const hoje = new Date()
  switch (periodo) {
    case 'este-mes':   return new Date(hoje.getFullYear(), hoje.getMonth(), 1).toISOString()
    case 'trimestre':  return new Date(hoje.getFullYear(), hoje.getMonth() - 3, 1).toISOString()
    case 'ano':        return new Date(hoje.getFullYear(), 0, 1).toISOString()
    default:           return null
  }
}
