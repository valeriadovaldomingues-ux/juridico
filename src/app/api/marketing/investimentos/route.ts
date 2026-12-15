import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { exigirSocio, lerJson, respostaErroBanco } from '@/lib/marketing/api'
import { lerInvestimento } from '@/lib/marketing/validacao'

// POST /api/marketing/investimentos — cada gasto é uma linha (livro-razão). Não há DELETE: erro se corrige por estorno.
export async function POST(req: NextRequest) {
  const auth = await exigirSocio()
  if (auth instanceof NextResponse) return auth
  const lido = lerInvestimento(await lerJson(req))
  if (!lido.ok) return NextResponse.json({ error: lido.erro }, { status: 400 })
  const supabase = await createClient()

  // A campanha precisa ser do mesmo canal do lançamento.
  if (lido.dados.campanha_id) {
    const { data: camp } = await supabase.from('marketing_campanhas').select('canal_id').eq('id', lido.dados.campanha_id).maybeSingle()
    if (!camp) return NextResponse.json({ error: 'Campanha não encontrada.' }, { status: 400 })
    if (camp.canal_id !== lido.dados.canal_id) return NextResponse.json({ error: 'A campanha escolhida não pertence a esse canal.' }, { status: 400 })
  }
  const { data, error } = await supabase.from('marketing_investimentos')
    .insert({ ...lido.dados, criado_por: auth.userId }).select('*').single()
  if (error) return respostaErroBanco(error, 'Não foi possível registrar o investimento.')
  return NextResponse.json(data, { status: 201 })
}
