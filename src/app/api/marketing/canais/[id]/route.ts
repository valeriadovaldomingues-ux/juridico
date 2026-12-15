import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { exigirSocio, lerJson, respostaErroBanco } from '@/lib/marketing/api'
import { ehUUID, lerCanal } from '@/lib/marketing/validacao'

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await exigirSocio()
  if (auth instanceof NextResponse) return auth
  const { id } = await params
  if (!ehUUID(id)) return NextResponse.json({ error: 'Canal inválido.' }, { status: 400 })
  const lido = lerCanal(await lerJson(req), 'editar')
  if (!lido.ok) return NextResponse.json({ error: lido.erro }, { status: 400 })
  const supabase = await createClient()
  const { data, error } = await supabase.from('marketing_canais')
    .update({ ...lido.dados, atualizado_por: auth.userId }).eq('id', id).select('*').maybeSingle()
  if (error) return respostaErroBanco(error, 'Não foi possível atualizar o canal.')
  if (!data) return NextResponse.json({ error: 'Canal não encontrado.' }, { status: 404 })
  return NextResponse.json(data)
}
