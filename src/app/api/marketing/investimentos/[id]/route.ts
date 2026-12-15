import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { exigirSocio, lerJson, respostaErroBanco } from '@/lib/marketing/api'
import { ehUUID, lerEstorno } from '@/lib/marketing/validacao'

// PATCH { acao: 'validar' } | { acao: 'estornar', motivo }
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await exigirSocio()
  if (auth instanceof NextResponse) return auth
  const { id } = await params
  if (!ehUUID(id)) return NextResponse.json({ error: 'Lançamento inválido.' }, { status: 400 })
  const corpo = (await lerJson(req)) as { acao?: string } | null
  const supabase = await createClient()

  const { data: atual } = await supabase.from('marketing_investimentos').select('situacao').eq('id', id).maybeSingle()
  if (!atual) return NextResponse.json({ error: 'Lançamento não encontrado.' }, { status: 404 })
  if (atual.situacao === 'estornado') return NextResponse.json({ error: 'Este lançamento já foi estornado.' }, { status: 409 })

  let alteracao: Record<string, unknown>
  if (corpo?.acao === 'validar') {
    if (atual.situacao === 'validado') return NextResponse.json({ error: 'Este lançamento já está validado.' }, { status: 409 })
    alteracao = { situacao: 'validado', validado_por: auth.userId, validado_em: new Date().toISOString() }
  } else if (corpo?.acao === 'estornar') {
    const lido = lerEstorno(corpo)
    if (!lido.ok) return NextResponse.json({ error: lido.erro }, { status: 400 })
    alteracao = { situacao: 'estornado', estorno_motivo: lido.dados.motivo }
  } else {
    return NextResponse.json({ error: 'Ação inválida.' }, { status: 400 })
  }
  const { data, error } = await supabase.from('marketing_investimentos').update(alteracao).eq('id', id).select('*').single()
  if (error) return respostaErroBanco(error, 'Não foi possível atualizar o lançamento.')
  return NextResponse.json(data)
}
