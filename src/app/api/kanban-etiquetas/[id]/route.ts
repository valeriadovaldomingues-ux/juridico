import { NextRequest, NextResponse } from 'next/server'
import { contextoDaConversa, erroInterno, responderFalha } from '@/lib/kanban/conversa-servidor'
import { apagarEtiqueta, editarEtiqueta } from '@/lib/kanban/etiquetas-servidor'

type Rota = { params: Promise<{ id: string }> }

/** PATCH { nome?, cor? } — quem criou a etiqueta, sócio e gerente. */
export async function PATCH(req: NextRequest, { params }: Rota) {
  const ctx = await contextoDaConversa()
  if (ctx instanceof NextResponse) return ctx
  try {
    const { id } = await params
    const corpo = await req.json().catch(() => null) as { nome?: unknown; cor?: unknown } | null
    const r = await editarEtiqueta(ctx.db, ctx.quem, id, corpo ?? {})
    return r.ok ? NextResponse.json(r.etiqueta) : responderFalha(r)
  } catch (e) { return erroInterno('etiquetas', e) }
}

/** DELETE — apaga a etiqueta e a tira de todos os cartões (os cartões ficam). */
export async function DELETE(_req: NextRequest, { params }: Rota) {
  const ctx = await contextoDaConversa()
  if (ctx instanceof NextResponse) return ctx
  try {
    const { id } = await params
    const r = await apagarEtiqueta(ctx.db, ctx.quem, id)
    return r.ok ? NextResponse.json({ ok: true }) : responderFalha(r)
  } catch (e) { return erroInterno('etiquetas', e) }
}
