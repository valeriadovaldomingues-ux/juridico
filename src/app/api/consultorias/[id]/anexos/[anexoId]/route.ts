import { NextRequest, NextResponse } from 'next/server'
import { contextoDeConsultorias, erroInterno, responderFalha } from '@/lib/consultorias/contexto'
import { linkDoAnexo } from '@/lib/consultorias/servidor'

/** Abre o anexo: confere o login e redireciona para um endereço temporário. */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string; anexoId: string }> }) {
  const ctx = await contextoDeConsultorias()
  if (ctx instanceof NextResponse) return ctx
  try {
    const { id, anexoId } = await params
    const r = await linkDoAnexo(ctx.db, ctx.storage, id, anexoId)
    return r.ok ? NextResponse.redirect(r.url) : responderFalha(r)
  } catch (e) { return erroInterno('anexos', e) }
}
