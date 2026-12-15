import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { exigirSocio, lerJson, respostaErroBanco } from '@/lib/marketing/api'
import { lerOrcamento } from '@/lib/marketing/validacao'

// POST — cada aprovação é uma linha nova (só-inclusão). Alterar um orçamento já aprovado exige justificativa.
export async function POST(req: NextRequest) {
  const auth = await exigirSocio()
  if (auth instanceof NextResponse) return auth
  const lido = lerOrcamento(await lerJson(req))
  if (!lido.ok) return NextResponse.json({ error: lido.erro }, { status: 400 })
  const supabase = await createClient()

  let consulta = supabase.from('marketing_orcamentos').select('id', { count: 'exact', head: true }).eq('mes', lido.dados.mes)
  consulta = lido.dados.canal_id ? consulta.eq('canal_id', lido.dados.canal_id) : consulta.is('canal_id', null)
  const { count, error: erroConta } = await consulta
  if (erroConta) return respostaErroBanco(erroConta, 'Não foi possível verificar o orçamento do mês.')
  if ((count ?? 0) > 0 && !lido.dados.justificativa) {
    return NextResponse.json({ error: 'Já existe orçamento aprovado para este mês. Informe a justificativa da alteração.' }, { status: 400 })
  }
  const { data, error } = await supabase.from('marketing_orcamentos')
    .insert({ ...lido.dados, aprovado_por: auth.userId }).select('*').single()
  if (error) return respostaErroBanco(error, 'Não foi possível registrar o orçamento.')
  return NextResponse.json(data, { status: 201 })
}
