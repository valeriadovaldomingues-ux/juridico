import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { exigirSocio, lerJson, respostaErroBanco } from '@/lib/marketing/api'
import { ehUUID } from '@/lib/marketing/validacao'

// Respostas são só-inclusão: o histórico da conversa não se edita nem se apaga.
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await exigirSocio()
  if (auth instanceof NextResponse) return auth
  const { id } = await params
  if (!ehUUID(id)) return NextResponse.json({ error: 'Solicitação inválida.' }, { status: 400 })
  const corpo = (await lerJson(req)) as { texto?: unknown } | null
  const texto = typeof corpo?.texto === 'string' ? corpo.texto.trim() : ''
  if (!texto || texto.length > 4000) return NextResponse.json({ error: 'Escreva a resposta (até 4000 caracteres).' }, { status: 400 })

  const supabase = await createClient()
  const { data: sol } = await supabase.from('marketing_solicitacoes').select('autor_id').eq('id', id).maybeSingle()
  if (!sol) return NextResponse.json({ error: 'Solicitação não encontrada.' }, { status: 404 })
  const { data, error } = await supabase.from('marketing_solicitacao_respostas')
    .insert({ solicitacao_id: id, autor_id: auth.userId, texto }).select('*').single()
  if (error) return respostaErroBanco(error, 'Não foi possível registrar a resposta.')
  // Quem não é o autor respondendo = solicitação respondida.
  if (sol.autor_id !== auth.userId) {
    await supabase.from('marketing_solicitacoes').update({ status: 'respondida' }).eq('id', id)
  }
  return NextResponse.json(data, { status: 201 })
}
