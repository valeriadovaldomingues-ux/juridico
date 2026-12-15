import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { exigirFunil, lerJson, respostaErroBanco } from '@/lib/marketing/api'
import { lerOportunidade } from '@/lib/marketing/funil'
import { ehUUID } from '@/lib/marketing/validacao'

// PATCH /api/marketing/oportunidades/:id — muda de etapa e edita dados.
// Perder/desqualificar exige motivo e fechar exige valor contratado (validado aqui e no banco).
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await exigirFunil()
  if (auth instanceof NextResponse) return auth
  const { id } = await params
  if (!ehUUID(id)) return NextResponse.json({ error: 'Oportunidade inválida.' }, { status: 400 })
  const lido = lerOportunidade(await lerJson(req), 'editar', auth.role)
  if (!lido.ok) return NextResponse.json({ error: lido.erro }, { status: 400 })
  if (Object.keys(lido.dados).length === 0) return NextResponse.json({ error: 'Nada para atualizar.' }, { status: 400 })

  const supabase = await createClient()
  const { data, error } = await supabase.from('marketing_oportunidades').update(lido.dados).eq('id', id).select('*').maybeSingle()
  if (error) return respostaErroBanco(error, 'Não foi possível atualizar a oportunidade.')
  if (!data) return NextResponse.json({ error: 'Oportunidade não encontrada.' }, { status: 404 })
  return NextResponse.json(data)
}
