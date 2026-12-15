import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { exigirSocio, lerJson, respostaErroBanco } from '@/lib/marketing/api'
import { lerCanal } from '@/lib/marketing/validacao'

export async function GET() {
  const auth = await exigirSocio()
  if (auth instanceof NextResponse) return auth
  const supabase = await createClient()
  const { data, error } = await supabase.from('marketing_canais').select('*').order('nome')
  if (error) return respostaErroBanco(error, 'Não foi possível carregar os canais.')
  return NextResponse.json(data)
}

export async function POST(req: NextRequest) {
  const auth = await exigirSocio()
  if (auth instanceof NextResponse) return auth
  const lido = lerCanal(await lerJson(req), 'criar')
  if (!lido.ok) return NextResponse.json({ error: lido.erro }, { status: 400 })
  const supabase = await createClient()
  const { data, error } = await supabase.from('marketing_canais')
    .insert({ ...lido.dados, criado_por: auth.userId, atualizado_por: auth.userId }).select('*').single()
  if (error) return respostaErroBanco(error, 'Não foi possível criar o canal.')
  return NextResponse.json(data, { status: 201 })
}
