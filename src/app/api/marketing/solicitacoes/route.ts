import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { exigirSocio, lerJson, respostaErroBanco } from '@/lib/marketing/api'
import { lerSolicitacao } from '@/lib/marketing/validacao'

export async function POST(req: NextRequest) {
  const auth = await exigirSocio()
  if (auth instanceof NextResponse) return auth
  const lido = lerSolicitacao(await lerJson(req))
  if (!lido.ok) return NextResponse.json({ error: lido.erro }, { status: 400 })
  const supabase = await createClient()
  const { data, error } = await supabase.from('marketing_solicitacoes')
    .insert({ ...lido.dados, autor_id: auth.userId }).select('*').single()
  if (error) return respostaErroBanco(error, 'Não foi possível registrar a solicitação.')
  return NextResponse.json(data, { status: 201 })
}
