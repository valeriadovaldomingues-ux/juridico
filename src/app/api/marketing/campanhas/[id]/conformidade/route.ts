import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { exigirSocio, lerJson, respostaErroBanco } from '@/lib/marketing/api'
import { lerConformidade } from '@/lib/marketing/conformidade'
import { ehUUID } from '@/lib/marketing/validacao'

// PATCH /api/marketing/campanhas/:id/conformidade
// Guarda a conferência feita por uma PESSOA (quem e quando). O sistema não aprova sozinho
// e não bloqueia a campanha: só registra e avisa quando um item não foi conferido.
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await exigirSocio()
  if (auth instanceof NextResponse) return auth
  const { id } = await params
  if (!ehUUID(id)) return NextResponse.json({ error: 'Campanha inválida.' }, { status: 400 })
  const lido = lerConformidade(await lerJson(req))
  if (!lido.ok) return NextResponse.json({ error: lido.erro }, { status: 400 })

  const supabase = await createClient()
  const atual = await supabase.from('marketing_campanhas').select('conformidade').eq('id', id).maybeSingle()
  if (atual.error) return respostaErroBanco(atual.error, 'Não foi possível ler a campanha.')
  if (!atual.data) return NextResponse.json({ error: 'Campanha não encontrada.' }, { status: 404 })

  const anterior = (atual.data as { conformidade?: { itens?: Record<string, boolean> } }).conformidade?.itens ?? {}
  const conformidade = { itens: { ...anterior, ...lido.dados.itens }, revisado_por: auth.userId, revisado_em: new Date().toISOString() }
  const { data, error } = await supabase.from('marketing_campanhas').update({ conformidade, atualizado_por: auth.userId }).eq('id', id).select('id, conformidade').maybeSingle()
  if (error) return respostaErroBanco(error, 'Não foi possível salvar o checklist.')
  if (!data) return NextResponse.json({ error: 'Campanha não encontrada.' }, { status: 404 })
  return NextResponse.json(data)
}
