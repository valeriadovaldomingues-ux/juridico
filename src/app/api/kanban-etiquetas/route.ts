import { NextRequest, NextResponse } from 'next/server'
import { contextoDaConversa, erroInterno, responderFalha } from '@/lib/kanban/conversa-servidor'
import { criarEtiqueta, listarEtiquetas } from '@/lib/kanban/etiquetas-servidor'

/** GET — as etiquetas da equipe (todas as pessoas veem as mesmas). */
export async function GET() {
  const ctx = await contextoDaConversa()
  if (ctx instanceof NextResponse) return ctx
  try {
    return NextResponse.json({ etiquetas: await listarEtiquetas(ctx.db), eu: { id: ctx.quem.id, role: ctx.quem.role } })
  } catch (e) { return erroInterno('etiquetas', e) }
}

/** POST { nome?, cor } — cria uma etiqueta nova. */
export async function POST(req: NextRequest) {
  const ctx = await contextoDaConversa()
  if (ctx instanceof NextResponse) return ctx
  try {
    const corpo = await req.json().catch(() => null) as { nome?: unknown; cor?: unknown } | null
    const r = await criarEtiqueta(ctx.db, ctx.quem, corpo ?? {})
    return r.ok ? NextResponse.json(r.etiqueta, { status: 201 }) : responderFalha(r)
  } catch (e) { return erroInterno('etiquetas', e) }
}
