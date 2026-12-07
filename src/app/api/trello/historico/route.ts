// POST /api/trello/historico — traz comentários, anexos e checklists do Trello. A tela chama várias vezes:
// { passo: 'registrar' } uma vez e depois { passo: 'arquivos' } até `restantes` chegar a zero.
import { NextRequest, NextResponse } from 'next/server'
import { apiGuard } from '@/lib/auth/api-guard'
import { createServiceClient } from '@/lib/supabase/service'
import { BUCKET_ANEXOS, type Db } from '@/lib/kanban/conversa'
import { copiarArquivos, importarHistorico } from '@/lib/trello/historico'
import { fonteDoTrello } from '@/lib/trello/historico-api'
import type { UserRole } from '@/types'

const ALLOWED: UserRole[] = ['gerente', 'socio']
export const maxDuration = 60

export async function POST(req: NextRequest) {
  const auth = await apiGuard(ALLOWED)
  if (auth instanceof NextResponse) return auth

  const corpo = await req.json().catch(() => null) as { passo?: unknown } | null
  const servico = createServiceClient()
  const { data: integracao } = await servico.from('trello_integrations').select('board_id, api_key, api_token').eq('ativo', true).limit(1).maybeSingle()
  if (!integracao) return NextResponse.json({ error: 'Nenhuma integração com o Trello configurada.' }, { status: 404 })
  const fonte = fonteDoTrello(integracao.board_id, integracao.api_key, integracao.api_token)

  try {
    const db = servico as unknown as Db
    if (corpo?.passo === 'arquivos') return NextResponse.json(await copiarArquivos(db, servico.storage.from(BUCKET_ANEXOS), fonte))
    return NextResponse.json(await importarHistorico(db, fonte))
  } catch (e) {
    const motivo = e instanceof Error ? e.message : 'erro desconhecido'
    console.error('[trello/historico]', motivo)
    return NextResponse.json({ error: `Não consegui importar: ${motivo}` }, { status: 502 })
  }
}
