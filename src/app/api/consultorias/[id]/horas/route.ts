import { NextRequest, NextResponse } from 'next/server'
import { contextoDeConsultorias, erroInterno, responderFalha } from '@/lib/consultorias/contexto'
import { apagarHoras, editarHoras, lancarHoras } from '@/lib/consultorias/servidor'

// Horas gastas NA consultoria. Entram no relatório de horas do cliente (mesma tabela das Horas), sem item na Agenda.
type Rota = { params: Promise<{ id: string }> }

export async function POST(req: NextRequest, { params }: Rota) {
  const ctx = await contextoDeConsultorias()
  if (ctx instanceof NextResponse) return ctx
  try {
    const { id } = await params
    const corpo = await req.json().catch(() => ({})) as Record<string, unknown>
    const r = await lancarHoras(ctx.db, ctx.quem, id, corpo)
    return r.ok ? NextResponse.json({ id: r.id }, { status: 201 }) : responderFalha(r)
  } catch (e) { return erroInterno('horas', e) }
}

export async function PATCH(req: NextRequest, { params }: Rota) {
  const ctx = await contextoDeConsultorias()
  if (ctx instanceof NextResponse) return ctx
  try {
    const { id } = await params
    const corpo = await req.json().catch(() => ({})) as Record<string, unknown>
    const r = await editarHoras(ctx.db, ctx.quem, id, req.nextUrl.searchParams.get('horaId') ?? '', corpo)
    return r.ok ? NextResponse.json({ ok: true }) : responderFalha(r)
  } catch (e) { return erroInterno('horas', e) }
}

export async function DELETE(req: NextRequest, { params }: Rota) {
  const ctx = await contextoDeConsultorias()
  if (ctx instanceof NextResponse) return ctx
  try {
    const { id } = await params
    const r = await apagarHoras(ctx.db, ctx.quem, id, req.nextUrl.searchParams.get('horaId') ?? '')
    return r.ok ? NextResponse.json({ ok: true }) : responderFalha(r)
  } catch (e) { return erroInterno('horas', e) }
}
