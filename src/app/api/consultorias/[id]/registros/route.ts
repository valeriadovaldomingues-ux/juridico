import { NextRequest, NextResponse } from 'next/server'
import { contextoDeConsultorias, erroInterno, responderFalha } from '@/lib/consultorias/contexto'
import { adicionarRegistro, apagarRegistro } from '@/lib/consultorias/servidor'

type Rota = { params: Promise<{ id: string }> }

export async function POST(req: NextRequest, { params }: Rota) {
  const ctx = await contextoDeConsultorias()
  if (ctx instanceof NextResponse) return ctx
  try {
    const { id } = await params
    const corpo = await req.json().catch(() => ({})) as Record<string, unknown>
    const r = await adicionarRegistro(ctx.db, ctx.quem, id, corpo)
    return r.ok ? NextResponse.json({ id: r.id }, { status: 201 }) : responderFalha(r)
  } catch (e) { return erroInterno('registros', e) }
}

export async function DELETE(req: NextRequest, { params }: Rota) {
  const ctx = await contextoDeConsultorias()
  if (ctx instanceof NextResponse) return ctx
  try {
    const { id } = await params
    const r = await apagarRegistro(ctx.db, ctx.quem, id, req.nextUrl.searchParams.get('registroId') ?? '')
    return r.ok ? NextResponse.json({ ok: true }) : responderFalha(r)
  } catch (e) { return erroInterno('registros', e) }
}
