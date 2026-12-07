import { NextRequest, NextResponse } from 'next/server'
import { BUCKET_ANEXOS, apagarAnexo, confirmarAnexo, solicitarAnexo } from '@/lib/kanban/conversa'
import { contextoDaConversa, erroInterno, responderFalha } from '@/lib/kanban/conversa-servidor'

type Rota = { params: Promise<{ id: string }> }

/** 1º passo do envio: valida e devolve a autorização para o navegador mandar o arquivo direto ao Storage. */
export async function POST(req: NextRequest, { params }: Rota) {
  const ctx = await contextoDaConversa()
  if (ctx instanceof NextResponse) return ctx
  try {
    const { id } = await params
    const corpo = await req.json().catch(() => ({})) as { nome?: unknown; tamanho?: unknown; tipo?: unknown }
    const r = await solicitarAnexo(ctx.db, ctx.storage, ctx.quem, id, corpo)
    return r.ok ? NextResponse.json({ ...r, bucket: BUCKET_ANEXOS }, { status: 201 }) : responderFalha(r)
  } catch (e) { return erroInterno('anexos', e) }
}

/** 2º passo: confere que o arquivo chegou e só então mostra o anexo. */
export async function PATCH(req: NextRequest, { params }: Rota) {
  const ctx = await contextoDaConversa()
  if (ctx instanceof NextResponse) return ctx
  try {
    const { id } = await params
    const corpo = await req.json().catch(() => null) as { anexoId?: unknown } | null
    const r = await confirmarAnexo(ctx.db, ctx.storage, ctx.quem, id, String(corpo?.anexoId ?? ''))
    return r.ok ? NextResponse.json({ ok: true }) : responderFalha(r)
  } catch (e) { return erroInterno('anexos', e) }
}

export async function DELETE(req: NextRequest, { params }: Rota) {
  const ctx = await contextoDaConversa()
  if (ctx instanceof NextResponse) return ctx
  try {
    const { id } = await params
    const r = await apagarAnexo(ctx.db, ctx.storage, ctx.quem, id, req.nextUrl.searchParams.get('anexoId') ?? '')
    return r.ok ? NextResponse.json({ ok: true }) : responderFalha(r)
  } catch (e) { return erroInterno('anexos', e) }
}
