import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { exigirFunil, lerJson, respostaErroBanco } from '@/lib/marketing/api'
import { lerOportunidade } from '@/lib/marketing/funil'

// Funil comercial — sócios e comercial. No banco, a RLS repete a regra (marketing_pode_funil()).
// Não existe DELETE: oportunidade encerrada vira "perdida" ou "desqualificada", com motivo.
export async function POST(req: NextRequest) {
  const auth = await exigirFunil()
  if (auth instanceof NextResponse) return auth
  const lido = lerOportunidade(await lerJson(req), 'criar', auth.role)
  if (!lido.ok) return NextResponse.json({ error: lido.erro }, { status: 400 })

  const supabase = await createClient()
  const { data, error } = await supabase.from('marketing_oportunidades')
    .insert({ ...lido.dados, criado_por: auth.userId })
    .select('*').single()
  if (error) return respostaErroBanco(error, 'Não foi possível cadastrar a oportunidade.')
  return NextResponse.json(data, { status: 201 })
}
