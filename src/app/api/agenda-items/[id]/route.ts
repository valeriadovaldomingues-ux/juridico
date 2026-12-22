import { NextRequest, NextResponse } from 'next/server'
import { sincronizarGoogleEmSegundoPlano } from '@/lib/google/agenda-disparo'
import { createClient } from '@/lib/supabase/server'
import { createServiceClient } from '@/lib/supabase/service'
import { apiGuard } from '@/lib/auth/api-guard'
import { PAPEIS_EXCLUEM_AGENDA } from '@/lib/agenda/exclusao'
import { andamentoTemAta, carregarAndamento, registrarExclusaoDoAndamento } from '@/lib/processos/excluir-andamento'
import { podeExcluirAndamento } from '@/lib/processos/andamentos'

/**
 * DELETE /api/agenda-items/:id
 * Exclui o lançamento inteiro, para sair dos relatórios: o item, as horas ligadas a ele e o andamento que
 * o originou. Toda a equipe exclui itens; se o item veio de um andamento, vale a permissão do andamento
 * (podeExcluirAndamento). Fica cópia em agenda_exclusoes_log e processo_andamentos_historico.
 */
export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await apiGuard(PAPEIS_EXCLUEM_AGENDA)
  if (auth instanceof NextResponse) return auth

  const { id } = await params
  if (!id) {
    return NextResponse.json({ error: 'ID ausente' }, { status: 400 })
  }

  const supabase = await createClient()
  const { data: item, error: erroItem } = await supabase
    .from('agenda_items').select('andamento_id').eq('id', id).maybeSingle()
  if (erroItem) return NextResponse.json({ error: erroItem.message }, { status: 500 })
  if (!item) return NextResponse.json({ error: 'Este item já não existe na agenda.' }, { status: 404 })

  // Lançamento que veio de um andamento: vale a mesma permissão de excluir o andamento no processo.
  const andamentoId = item.andamento_id as string | null
  const db = andamentoId ? createServiceClient() : null // o banco só deixa o sócio apagar andamento
  let historicoId: string | null = null
  if (db && andamentoId) {
    try {
      const { data: outros, error } = await db.from('agenda_items').select('id').eq('andamento_id', andamentoId).neq('id', id)
      if (error) throw new Error(error.message)
      if (!outros?.length) {
        const temAta = await andamentoTemAta(db, andamentoId)
        if (!podeExcluirAndamento(auth.role, temAta)) {
          return NextResponse.json({ error: temAta
            ? 'Este lançamento tem ata de audiência: só o sócio pode excluir.'
            : 'Este lançamento tem andamento no processo: peça a um advogado ou ao sócio para excluir.' }, { status: 403 })
        }
        const andamento = await carregarAndamento(db, andamentoId)
        if (andamento) {
          const historico = await registrarExclusaoDoAndamento(db, andamento, andamentoId, auth.userId)
          if (historico.error) throw new Error(historico.error.message)
          historicoId = historico.id
        }
      }
    } catch {
      return NextResponse.json({ error: 'Não foi possível conferir o andamento deste lançamento. Nada foi excluído.' }, { status: 500 })
    }
  }

  const { data: removidos, error } = await supabase
    .from('agenda_items')
    .delete()
    .eq('id', id)
    .select('id')

  if (error || !removidos?.length) {
    if (db && historicoId) await db.from('processo_andamentos_historico').delete().eq('id', historicoId)
    return error
      ? NextResponse.json({ error: error.message }, { status: 500 })
      : NextResponse.json({ error: 'O banco não permitiu excluir este item.' }, { status: 403 })
  }

  if (db && historicoId) {
    const { error: erroAndamento } = await db.from('processo_andamentos').delete().eq('id', andamentoId!)
    if (erroAndamento) {
      return NextResponse.json({ error: 'O item saiu da agenda, mas o andamento não foi apagado. Apague-o dentro do processo.' }, { status: 500 })
    }
  }

  sincronizarGoogleEmSegundoPlano() // apaga também o evento do Google, se houver
  return new NextResponse(null, { status: 204 })
}
