import { NextRequest, NextResponse } from 'next/server'
import { contextoDeConsultorias, erroInterno, responderFalha } from '@/lib/consultorias/contexto'
import { apagarConsultoria, editarConsultoria, obterConsultoria } from '@/lib/consultorias/servidor'

type Rota = { params: Promise<{ id: string }> }

export async function GET(_req: NextRequest, { params }: Rota) {
  const ctx = await contextoDeConsultorias()
  if (ctx instanceof NextResponse) return ctx
  try {
    const { id } = await params
    const consultoria = await obterConsultoria(ctx.db, id)
    return consultoria
      ? NextResponse.json({ consultoria, eu: { id: ctx.quem.id, role: ctx.quem.role } })
      : NextResponse.json({ error: 'Consultoria não encontrada.' }, { status: 404 })
  } catch (e) { return erroInterno('abrir', e) }
}

export async function PATCH(req: NextRequest, { params }: Rota) {
  const ctx = await contextoDeConsultorias()
  if (ctx instanceof NextResponse) return ctx
  try {
    const { id } = await params
    const corpo = await req.json().catch(() => ({})) as Record<string, unknown>
    const r = await editarConsultoria(ctx.db, ctx.quem, id, corpo)
    return r.ok ? NextResponse.json({ ok: true }) : responderFalha(r)
  } catch (e) { return erroInterno('editar', e) }
}

export async function DELETE(_req: NextRequest, { params }: Rota) {
  const ctx = await contextoDeConsultorias()
  if (ctx instanceof NextResponse) return ctx
  try {
    const { id } = await params
    const r = await apagarConsultoria(ctx.db, ctx.storage, ctx.quem, id)
    return r.ok ? NextResponse.json({ ok: true }) : responderFalha(r)
  } catch (e) { return erroInterno('apagar', e) }
}
