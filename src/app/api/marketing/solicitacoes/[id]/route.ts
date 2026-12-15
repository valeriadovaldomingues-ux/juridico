import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { exigirSocio, lerJson, respostaErroBanco } from '@/lib/marketing/api'
import { ehUUID, lerStatusSolicitacao } from '@/lib/marketing/validacao'

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await exigirSocio()
  if (auth instanceof NextResponse) return auth
  const { id } = await params
  if (!ehUUID(id)) return NextResponse.json({ error: 'Solicitação inválida.' }, { status: 400 })
  const lido = lerStatusSolicitacao(await lerJson(req))
  if (!lido.ok) return NextResponse.json({ error: lido.erro }, { status: 400 })
  const supabase = await createClient()
  const { data: atual } = await supabase.from('marketing_solicitacoes').select('visualizada_em').eq('id', id).maybeSingle()
  if (!atual) return NextResponse.json({ error: 'Solicitação não encontrada.' }, { status: 404 })
  const { data, error } = await supabase.from('marketing_solicitacoes').update({
    status: lido.dados.status,
    ...(!atual.visualizada_em && lido.dados.status !== 'pendente' ? { visualizada_em: new Date().toISOString() } : {}),
  }).eq('id', id).select('*').single()
  if (error) return respostaErroBanco(error, 'Não foi possível atualizar a solicitação.')
  return NextResponse.json(data)
}
