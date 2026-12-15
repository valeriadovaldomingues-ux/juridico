import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { exigirSocio, lerJson, respostaErroBanco } from '@/lib/marketing/api'
import { lerConfig } from '@/lib/marketing/validacao'

// PATCH { chave, valor } — limites dos alertas, editáveis pelos sócios (alteração fica na auditoria).
export async function PATCH(req: NextRequest) {
  const auth = await exigirSocio()
  if (auth instanceof NextResponse) return auth
  const lido = lerConfig(await lerJson(req))
  if (!lido.ok) return NextResponse.json({ error: lido.erro }, { status: 400 })
  const supabase = await createClient()
  const { data, error } = await supabase.from('marketing_config')
    .update({ valor: lido.dados.valor, atualizado_por: auth.userId }).eq('chave', lido.dados.chave).select('*').maybeSingle()
  if (error) return respostaErroBanco(error, 'Não foi possível salvar a configuração.')
  if (!data) return NextResponse.json({ error: 'Configuração não encontrada.' }, { status: 404 })
  return NextResponse.json(data)
}
