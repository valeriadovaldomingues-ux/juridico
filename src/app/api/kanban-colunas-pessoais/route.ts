import { NextRequest, NextResponse } from 'next/server'
import { apiGuard } from '@/lib/auth/api-guard'
import { createServiceClient } from '@/lib/supabase/service'
import { ehStatusDeColuna, limparNomeDaColuna } from '@/lib/kanban/colunas-pessoais'

// Qualquer pessoa da equipe: cada uma mexe só nos nomes das colunas do SEU "Meu quadro".
const ALLOWED: import('@/types').UserRole[] = ['estagiario', 'comercial', 'administrativo', 'advogado', 'gerente', 'socio']

/** GET — nomes que a pessoa logada deu às colunas do seu quadro: { nomes: { fazendo: 'Em andamento' } } */
export async function GET() {
  const auth = await apiGuard(ALLOWED)
  if (auth instanceof NextResponse) return auth

  const { data, error } = await createServiceClient()
    .from('kanban_colunas_pessoais')
    .select('status, nome')
    .eq('usuario_id', auth.userId)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  const nomes: Record<string, string> = {}
  for (const l of data ?? []) if (ehStatusDeColuna(l.status)) nomes[l.status] = l.nome
  return NextResponse.json({ nomes })
}

/** PUT { status, nome } — dá outro nome à coluna; nome vazio devolve o nome original. */
export async function PUT(request: NextRequest) {
  const auth = await apiGuard(ALLOWED)
  if (auth instanceof NextResponse) return auth

  let corpo: { status?: unknown; nome?: unknown }
  try { corpo = await request.json() } catch { return NextResponse.json({ error: 'Pedido inválido' }, { status: 400 }) }
  if (!ehStatusDeColuna(corpo.status)) return NextResponse.json({ error: 'Coluna inválida' }, { status: 400 })

  const nome = limparNomeDaColuna(corpo.nome)
  const tabela = createServiceClient().from('kanban_colunas_pessoais')
  const { error } = nome
    ? await tabela.upsert({ usuario_id: auth.userId, status: corpo.status, nome, atualizado_em: new Date().toISOString() })
    : await tabela.delete().eq('usuario_id', auth.userId).eq('status', corpo.status)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  return NextResponse.json({ status: corpo.status, nome })
}
