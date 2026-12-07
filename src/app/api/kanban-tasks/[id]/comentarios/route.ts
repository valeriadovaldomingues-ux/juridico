import { NextRequest, NextResponse } from 'next/server'
import { apagarComentario, comentar, listarConversa } from '@/lib/kanban/conversa'
import { contextoDaConversa, erroInterno, responderFalha } from '@/lib/kanban/conversa-servidor'

type Rota = { params: Promise<{ id: string }> }

/** Comentários e anexos do cartão, e quem está olhando (para a tela saber o que pode apagar). */
export async function GET(_req: NextRequest, { params }: Rota) {
  const ctx = await contextoDaConversa()
  if (ctx instanceof NextResponse) return ctx
  try {
    const { id } = await params
    return NextResponse.json({ ...(await listarConversa(ctx.db, id)), eu: { id: ctx.quem.id, role: ctx.quem.role } })
  } catch (e) { return erroInterno('comentarios', e) }
}

export async function POST(req: NextRequest, { params }: Rota) {
  const ctx = await contextoDaConversa()
  if (ctx instanceof NextResponse) return ctx
  try {
    const { id } = await params
    const corpo = await req.json().catch(() => null) as { texto?: unknown } | null
    const r = await comentar(ctx.db, ctx.quem, id, corpo?.texto)
    return r.ok ? NextResponse.json(r.comentario, { status: 201 }) : responderFalha(r)
  } catch (e) { return erroInterno('comentarios', e) }
}

export async function DELETE(req: NextRequest, { params }: Rota) {
  const ctx = await contextoDaConversa()
  if (ctx instanceof NextResponse) return ctx
  try {
    const { id } = await params
    const r = await apagarComentario(ctx.db, ctx.quem, id, req.nextUrl.searchParams.get('comentarioId') ?? '')
    return r.ok ? NextResponse.json({ ok: true }) : responderFalha(r)
  } catch (e) { return erroInterno('comentarios', e) }
}
