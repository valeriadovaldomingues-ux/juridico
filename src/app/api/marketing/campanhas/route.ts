import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { exigirSocio, lerJson, respostaErroBanco } from '@/lib/marketing/api'
import { lerCampanha, METRICAS_INTEIRAS, METRICAS_DINHEIRO } from '@/lib/marketing/validacao'

// Marketing — só sócios (exigirSocio) e, no banco, RLS current_user_role() = 'socio'.

export async function GET() {
  const auth = await exigirSocio()
  if (auth instanceof NextResponse) return auth
  const supabase = await createClient()
  const { data, error } = await supabase.from('marketing_campanhas').select('*').order('created_at', { ascending: false })
  if (error) return respostaErroBanco(error, 'Não foi possível carregar as campanhas.')
  return NextResponse.json(data)
}

export async function POST(req: NextRequest) {
  const auth = await exigirSocio()
  if (auth instanceof NextResponse) return auth
  const lido = lerCampanha(await lerJson(req), 'criar')
  if (!lido.ok) return NextResponse.json({ error: lido.erro }, { status: 400 })

  const temResultado = [...METRICAS_INTEIRAS, ...METRICAS_DINHEIRO].some(c => c in lido.dados && lido.dados[c] !== null)
  const supabase = await createClient()
  const { data, error } = await supabase.from('marketing_campanhas').insert({
    ...lido.dados,
    criado_por: auth.userId,
    atualizado_por: auth.userId,
    ...(temResultado ? { metricas_fonte: 'manual', metricas_atualizadas_em: new Date().toISOString(), metricas_atualizadas_por: auth.userId } : {}),
  }).select('*').single()
  if (error) return respostaErroBanco(error, 'Não foi possível criar a campanha.')
  return NextResponse.json(data, { status: 201 })
}
