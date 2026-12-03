import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { apiGuard } from '@/lib/auth/api-guard'

const ALLOWED: import('@/types').UserRole[] = ['estagiario', 'comercial', 'administrativo', 'advogado', 'gerente', 'socio']
const MAX_ITENS = 500

/**
 * PATCH /api/kanban-tasks/ordem — grava a ordem manual de vários cartões de uma vez
 * (ao arrastar, a coluna é renumerada). Body: { itens: [{ id, ordem }] }. Só mexe em `ordem`.
 */
export async function PATCH(request: NextRequest) {
  const auth = await apiGuard(ALLOWED)
  if (auth instanceof NextResponse) return auth

  const corpo = await request.json().catch(() => null) as { itens?: unknown } | null
  if (!corpo || !Array.isArray(corpo.itens) || corpo.itens.length === 0 || corpo.itens.length > MAX_ITENS) {
    return NextResponse.json({ error: `Envie { itens: [{ id, ordem }] } com 1 a ${MAX_ITENS} itens.` }, { status: 400 })
  }
  const itens = corpo.itens.map(i => {
    const o = (i && typeof i === 'object' ? i : {}) as { id?: unknown; ordem?: unknown }
    return { id: typeof o.id === 'string' ? o.id : '', ordem: typeof o.ordem === 'number' && Number.isInteger(o.ordem) ? o.ordem : NaN }
  })
  if (itens.some(i => !i.id || Number.isNaN(i.ordem))) {
    return NextResponse.json({ error: 'Cada item precisa de id e ordem (número inteiro).' }, { status: 400 })
  }

  const supabase = await createClient()
  const resultados = await Promise.all(itens.map(i => supabase.from('kanban_tasks').update({ ordem: i.ordem }).eq('id', i.id)))
  const falha = resultados.find(r => r.error)
  if (falha?.error) return NextResponse.json({ error: falha.error.message }, { status: 500 })
  return NextResponse.json({ ok: true, atualizados: itens.length })
}
