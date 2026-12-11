import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { apiGuard } from '@/lib/auth/api-guard'
import { calculateSimpleSLA } from '@/lib/kanban-sla'
import { camposDoDestino } from '@/lib/kanban/destino-cartao'
import { concluirItemDaAgenda } from '@/lib/kanban/agenda-do-cartao'

const ALLOWED: import('@/types').UserRole[] = ['estagiario', 'comercial', 'administrativo', 'advogado', 'gerente', 'socio']

/** PATCH /api/kanban-tasks/:id — atualiza status, responsável, ordem ou campos do card */
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await apiGuard(ALLOWED)
  if (auth instanceof NextResponse) return auth

  const { id } = await params
  if (!id) return NextResponse.json({ error: 'ID ausente' }, { status: 400 })

  const body = await request.json()
  const supabase = await createClient()

  // Busca estado atual para registrar histórico e recalcular SLA
  const { data: current } = await supabase
    .from('kanban_tasks')
    .select('status, responsavel_id, tipo, origem, data, prioridade, sla_due_at, created_at, arquivado, trello_list_id, trello_lista_vista, agenda_item_id')
    .eq('id', id)
    .single()

  const updates: Record<string, unknown> = { updated_at: new Date().toISOString() }

  const allowedFields = [
    'titulo', 'descricao', 'tipo', 'status', 'prioridade', 'responsavel_id',
    'processo_id', 'numero_processo', 'partes_resumidas', 'area_juridica',
    'pendencia_motivo', 'publicacao_id', 'origem', 'data', 'ordem', 'arquivado',
  ]
  for (const f of allowedFields) {
    if (f in body) updates[f] = body[f]
  }

  // Arrastado para uma lista do quadro ou para "Sem responsável" (para uma pessoa basta o responsavel_id).
  if (typeof body.destino_coluna === 'string') {
    const { trello_list_id } = camposDoDestino(body.destino_coluna)
    // Cartão do Trello: guarda a lista em que ele está lá, para a sincronização não desfazer a mudança.
    const listaNoTrello = current?.origem === 'trello' ? current.trello_lista_vista ?? current.trello_list_id : null
    updates.responsavel_id = null
    if (trello_list_id) {
      const { data: lista } = await supabase
        .from('trello_list_mappings')
        .select('trello_list_id, trello_list_name, posicao')
        .eq('trello_list_id', trello_list_id)
        .maybeSingle()
      if (!lista) return NextResponse.json({ error: 'Lista não encontrada' }, { status: 400 })
      updates.trello_list_id   = trello_list_id
      updates.trello_list_nome = lista.trello_list_name
      updates.trello_list_pos  = lista.posicao
      updates.trello_lista_vista = trello_list_id === listaNoTrello ? null : listaNoTrello
    } else {
      updates.trello_list_nome   = null
      updates.trello_lista_vista = listaNoTrello
    }
  }

  // Arquivar/restaurar: mantém arquivado_em/arquivado_por consistentes
  const arquivadoMudou = 'arquivado' in body && current?.arquivado !== body.arquivado
  if (arquivadoMudou) {
    updates.arquivado_em = body.arquivado ? new Date().toISOString() : null
    updates.arquivado_por = body.arquivado ? auth.userId : null
  }

  // Se concluindo, registra timestamp
  if (body.status === 'concluido' && current?.status !== 'concluido') {
    updates.concluido_em = new Date().toISOString()
  } else if (body.status && body.status !== 'concluido') {
    updates.concluido_em = null
  }

  // ── Recalcular SLA ─────────────────────────────────────────────────────────
  // Recalcula sempre que qualquer campo relevante (status, data, tipo, origem,
  // prioridade) mudar — função é barata, sem IO.
  const slaInputMudou = ['status', 'data', 'tipo', 'origem', 'prioridade'].some(f => f in body)

  if (current && slaInputMudou) {
    const sla = calculateSimpleSLA({
      tipo:       (updates.tipo       ?? current.tipo)       as string | null,
      origem:     (updates.origem     ?? current.origem)     as string,
      data:       (updates.data       ?? current.data)       as string | null,
      status:     (updates.status     ?? current.status)     as string,
      prioridade: (updates.prioridade ?? current.prioridade) as string | null,
    })
    updates.sla_level  = sla.sla_level
    updates.sla_due_at = sla.sla_due_at
  }

  const { data, error } = await supabase
    .from('kanban_tasks')
    .update(updates)
    .eq('id', id)
    .select(`*, responsavel:profiles!responsavel_id(id, nome, cor_kanban), processo:processos!processo_id(id, titulo, numero_processo)`)
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  // Cartão ligado a um compromisso da Agenda: ao concluir o cartão, o compromisso também é concluído.
  if (body.status === 'concluido' && current?.status !== 'concluido') {
    await concluirItemDaAgenda(supabase, current?.agenda_item_id as string | null | undefined)
  }

  // Registrar histórico de movimentação
  const statusMudou      = body.status && current?.status !== body.status
  const responsavelMudou = 'responsavel_id' in updates && current?.responsavel_id !== updates.responsavel_id

  // Detectar edição de outros campos (titulo, descricao, prioridade, data, etc.)
  const camposEdicao = ['titulo', 'descricao', 'prioridade', 'data', 'area_juridica', 'pendencia_motivo']
  const outrosCamposMudaram = camposEdicao.some(f => f in body) || 'destino_coluna' in body

  const acao = arquivadoMudou                  ? (body.arquivado ? 'arquivamento' : 'restauracao')
             : statusMudou && responsavelMudou ? 'status_responsavel'
             : statusMudou                     ? 'status'
             : responsavelMudou                ? 'responsavel'
             : outrosCamposMudaram             ? 'edicao'
             : null

  if (acao) {
    await supabase.from('kanban_historico').insert({
      task_id:             id,
      usuario_id:          auth.userId,
      acao,
      de_status:           statusMudou ? current?.status : null,
      para_status:         statusMudou ? body.status : null,
      de_responsavel_id:   responsavelMudou ? current?.responsavel_id : null,
      para_responsavel_id: responsavelMudou ? updates.responsavel_id : null,
    })
  }

  return NextResponse.json(data)
}

/** DELETE /api/kanban-tasks/:id */
export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await apiGuard(ALLOWED)
  if (auth instanceof NextResponse) return auth

  const { id } = await params
  if (!id) return NextResponse.json({ error: 'ID ausente' }, { status: 400 })

  const supabase = await createClient()
  const { error } = await supabase.from('kanban_tasks').delete().eq('id', id)

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return new NextResponse(null, { status: 204 })
}
