import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { apiGuard } from '@/lib/auth/api-guard'
import { calculateSimpleSLA } from '@/lib/kanban-sla'

const ALLOWED: import('@/types').UserRole[] = ['estagiario', 'comercial', 'administrativo', 'advogado', 'gerente', 'socio']

// Teto de segurança: mesmo com o filtro de arquivadas, uma consulta sem
// limite pode voltar a travar o board se o volume crescer sem controle.
const LIMITE_PADRAO = 2000

/**
 * GET /api/kanban-tasks — lista tarefas com perfis e processo.
 *
 * Por padrão retorna apenas tarefas NÃO arquivadas (`arquivado = false`).
 * Passe `?arquivadas=true` para listar somente as arquivadas (usado pelo
 * painel "Ver arquivadas"). Tarefas com `status='a_fazer'` acumuladas sem
 * SLA/prazo definido são candidatas a arquivamento — ver
 * supabase/kanban_arquivamento_migration.sql.
 */
export async function GET(request: NextRequest) {
  const auth = await apiGuard(ALLOWED)
  if (auth instanceof NextResponse) return auth

  const { searchParams } = new URL(request.url)
  const arquivadas = searchParams.get('arquivadas') === 'true'

  const supabase = await createClient()

  const { data, error } = await supabase
    .from('kanban_tasks')
    .select(`
      *,
      responsavel:profiles!responsavel_id(id, nome, cor_kanban),
      processo:processos!processo_id(id, titulo, numero_processo),
      kanban_comentarios(count),
      kanban_anexos(count),
      kanban_cartao_etiquetas(etiqueta:kanban_etiquetas(id, nome, cor))
    `)
    .eq('arquivado', arquivadas)
    .eq('kanban_anexos.pronto', true)
    .order('ordem', { ascending: true })
    .order('created_at', { ascending: true })
    .limit(LIMITE_PADRAO)

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json(data ?? [])
}

/** POST /api/kanban-tasks — cria nova tarefa */
export async function POST(req: NextRequest) {
  const auth = await apiGuard(ALLOWED)
  if (auth instanceof NextResponse) return auth

  const body = await req.json()
  const {
    titulo, descricao, status = 'a_fazer', prioridade = 'media',
    responsavel_id, processo_id, numero_processo, partes_resumidas,
    area_juridica, pendencia_motivo, publicacao_id,
    origem = 'manual',
    // aceita tanto 'data' (nome do campo KanbanTask) quanto 'prazo' (legado)
    data: dataField, prazo,
    tipo, categoria,
    trello_list_id,
  } = body

  const prazoFinal: string | null = dataField ?? prazo ?? null

  if (!titulo?.trim()) {
    return NextResponse.json({ error: 'Título obrigatório' }, { status: 400 })
  }
  if (categoria != null && categoria !== 'inicial' && categoria !== 'despacho') {
    return NextResponse.json({ error: "categoria deve ser 'inicial' ou 'despacho'" }, { status: 400 })
  }

  const supabase = await createClient()

  // Cartão criado dentro de uma lista do quadro: só vale sem responsável (com responsável vai para a pessoa),
  // e o nome e a posição vêm do cadastro das listas.
  let lista: { trello_list_id: string; trello_list_name: string | null; posicao: number | null } | null = null
  if (trello_list_id && !responsavel_id) {
    const { data: achada } = await supabase
      .from('trello_list_mappings')
      .select('trello_list_id, trello_list_name, posicao')
      .eq('trello_list_id', trello_list_id)
      .maybeSingle()
    if (!achada) return NextResponse.json({ error: 'Lista não encontrada' }, { status: 400 })
    lista = achada
  }

  // Próxima ordem dentro da coluna de status (sem filtrar por responsável)
  const { data: maxRow } = await supabase
    .from('kanban_tasks')
    .select('ordem')
    .eq('status', status)
    .order('ordem', { ascending: false })
    .limit(1)
    .maybeSingle()

  const ordem = maxRow ? maxRow.ordem + 1 : 0

  const now = new Date().toISOString()
  const sla = calculateSimpleSLA({ tipo, origem, data: prazoFinal, status, prioridade })

  const { data, error } = await supabase
    .from('kanban_tasks')
    .insert({
      titulo:           titulo.trim(),
      descricao:        descricao?.trim()        ?? null,
      // coluna é NOT NULL (default 'tarefa') — cair pra null aqui violava a
      // constraint sempre que o form de "Nova tarefa" não mandava tipo
      // (é o caso de toda criação manual no Kanban), quebrando a criação.
      tipo:             tipo                     ?? 'tarefa',
      categoria:        categoria                ?? null,
      criado_por:       auth.userId,
      status,
      prioridade,
      responsavel_id:   responsavel_id           ?? null,
      trello_list_id:   lista?.trello_list_id    ?? null,
      trello_list_nome: lista?.trello_list_name  ?? null,
      trello_list_pos:  lista?.posicao           ?? null,
      processo_id:      processo_id              ?? null,
      numero_processo:  numero_processo?.trim()  ?? null,
      partes_resumidas: partes_resumidas?.trim() ?? null,
      area_juridica:    area_juridica            ?? null,
      pendencia_motivo: pendencia_motivo?.trim() ?? null,
      publicacao_id:    publicacao_id            ?? null,
      origem,
      data:             prazoFinal,
      concluido_em:     status === 'concluido' ? now : null,
      ordem,
      sla_level:        sla.sla_level,
      sla_due_at:       sla.sla_due_at,
      updated_at:       now,
    })
    .select(`*, responsavel:profiles!responsavel_id(id, nome, cor_kanban), processo:processos!processo_id(id, titulo, numero_processo)`)
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  // Registrar criação no histórico
  await supabase.from('kanban_historico').insert({
    task_id:             data.id,
    usuario_id:          auth.userId,
    acao:                'criacao',
    para_status:         status,
    para_responsavel_id: responsavel_id ?? null,
  })

  return NextResponse.json(data, { status: 201 })
}
