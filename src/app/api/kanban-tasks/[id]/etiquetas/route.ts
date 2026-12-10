import { NextRequest, NextResponse } from 'next/server'
import { contextoDaConversa, erroInterno, responderFalha } from '@/lib/kanban/conversa-servidor'
import { definirEtiquetasDoCartao } from '@/lib/kanban/etiquetas-servidor'

type Rota = { params: Promise<{ id: string }> }

/** PUT { etiqueta_ids: string[] } — troca as etiquetas deste cartão pela lista informada. */
export async function PUT(req: NextRequest, { params }: Rota) {
  const ctx = await contextoDaConversa()
  if (ctx instanceof NextResponse) return ctx
  try {
    const { id } = await params
    const corpo = await req.json().catch(() => null) as { etiqueta_ids?: unknown } | null
    const r = await definirEtiquetasDoCartao(ctx.db, id, corpo?.etiqueta_ids)
    return r.ok ? NextResponse.json({ etiquetas: r.etiquetas }) : responderFalha(r)
  } catch (e) { return erroInterno('etiquetas', e) }
}
