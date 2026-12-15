import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { exigirFunil, lerJson, respostaErroBanco } from '@/lib/marketing/api'
import { lerInteracao } from '@/lib/marketing/funil'
import { ehUUID } from '@/lib/marketing/validacao'

// POST /api/marketing/oportunidades/:id/interacoes — só inclui; interação não se edita nem se apaga.
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await exigirFunil()
  if (auth instanceof NextResponse) return auth
  const { id } = await params
  if (!ehUUID(id)) return NextResponse.json({ error: 'Oportunidade inválida.' }, { status: 400 })
  const corpo = await lerJson(req)
  const lido = lerInteracao({ ...(typeof corpo === 'object' && corpo !== null ? corpo : {}), oportunidade_id: id })
  if (!lido.ok) return NextResponse.json({ error: lido.erro }, { status: 400 })

  const supabase = await createClient()
  const { data, error } = await supabase.from('marketing_oportunidade_interacoes')
    .insert({ ...lido.dados, autor_id: auth.userId }).select('*').single()
  if (error) return respostaErroBanco(error, 'Não foi possível registrar a interação.')
  return NextResponse.json(data, { status: 201 })
}
