import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { exigirSocio, lerJson, respostaErroBanco } from '@/lib/marketing/api'
import { ehUUID, lerCampanha, METRICAS_INTEIRAS, METRICAS_DINHEIRO } from '@/lib/marketing/validacao'

// PATCH /api/marketing/campanhas/:id — não existe DELETE: campanha se cancela/encerra por status.
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await exigirSocio()
  if (auth instanceof NextResponse) return auth
  const { id } = await params
  if (!ehUUID(id)) return NextResponse.json({ error: 'Campanha inválida.' }, { status: 400 })
  const lido = lerCampanha(await lerJson(req), 'editar')
  if (!lido.ok) return NextResponse.json({ error: lido.erro }, { status: 400 })

  // Mexeu em resultado → carimba quem e quando atualizou (transparência).
  const mexeuEmResultado = [...METRICAS_INTEIRAS, ...METRICAS_DINHEIRO, 'nao_aplicavel'].some(c => c in lido.dados)
  const supabase = await createClient()
  const { data, error } = await supabase.from('marketing_campanhas').update({
    ...lido.dados,
    atualizado_por: auth.userId,
    ...(mexeuEmResultado ? { metricas_fonte: 'manual', metricas_atualizadas_em: new Date().toISOString(), metricas_atualizadas_por: auth.userId } : {}),
  }).eq('id', id).select('*').maybeSingle()
  if (error) return respostaErroBanco(error, 'Não foi possível atualizar a campanha.')
  if (!data) return NextResponse.json({ error: 'Campanha não encontrada.' }, { status: 404 })
  return NextResponse.json(data)
}
