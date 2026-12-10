import { NextRequest, NextResponse } from 'next/server'
import { contextoDeConsultorias, erroInterno, responderFalha } from '@/lib/consultorias/contexto'
import { criarConsultoria, listarConsultorias } from '@/lib/consultorias/servidor'

export async function GET(req: NextRequest) {
  const ctx = await contextoDeConsultorias()
  if (ctx instanceof NextResponse) return ctx
  try {
    const consultorias = await listarConsultorias(ctx.db, { incluirArquivadas: req.nextUrl.searchParams.get('arquivadas') === '1' })
    return NextResponse.json({ consultorias })
  } catch (e) { return erroInterno('listar', e) }
}

export async function POST(req: NextRequest) {
  const ctx = await contextoDeConsultorias()
  if (ctx instanceof NextResponse) return ctx
  try {
    const corpo = await req.json().catch(() => ({})) as Record<string, unknown>
    const r = await criarConsultoria(ctx.db, ctx.quem, corpo)
    return r.ok ? NextResponse.json({ id: r.id }, { status: 201 }) : responderFalha(r)
  } catch (e) { return erroInterno('criar', e) }
}
