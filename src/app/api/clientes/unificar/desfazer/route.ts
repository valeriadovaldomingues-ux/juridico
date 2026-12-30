import { NextResponse } from 'next/server'
import { apiGuard } from '@/lib/auth/api-guard'
import { createServiceClient } from '@/lib/supabase/service'
import { PAPEIS_UNIFICACAO, UUID } from '@/lib/clientes/unificacao'

export async function POST(req: Request) {
  const auth = await apiGuard(PAPEIS_UNIFICACAO)
  if (auth instanceof NextResponse) return auth
  const corpo = await req.json().catch(() => null)
  if (!UUID.test(corpo?.id ?? '')) return NextResponse.json({ error: 'Pedido inválido.' }, { status: 400 })

  const { data, error } = await createServiceClient().rpc('desfazer_unificacao', { p_id: corpo.id, p_usuario: auth.userId })
  if (error) return NextResponse.json({ error: error.message }, { status: 400 })
  return NextResponse.json(data)
}
