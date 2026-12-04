import { createClient } from '@supabase/supabase-js'
import { executarPasso, type Modo } from '@/lib/planilha-semanal/rotina'

// GET — um PASSO da rotina semanal "Analisar tramitação" → PLANILHA SEMANAL. Chamar de novo enquanto a resposta trouxer
// "continuar": true (o workflow do GitHub faz isso toda segunda-feira; a cron da Vercel é a rede de segurança).
//   ?modo=simulacao|real   sem isto: "real" só se PLANILHA_SEMANAL_ATIVA=1 na Vercel, senão "simulacao".
//   ?data=AAAA-MM-DD       segunda-feira da lista (padrão: a mais recente)
//   ?reiniciar=1           só simulação: descarta a simulação anterior desta data e recomeça
// O modo real nunca roda sem PLANILHA_SEMANAL_ATIVA=1: ativar é decisão explícita, depois de aprovar a simulação.
export const maxDuration = 300

export async function GET(request: Request) {
  const segredo = process.env.CRON_SECRET
  if (!segredo || (request.headers.get('authorization') ?? '') !== `Bearer ${segredo}`) return Response.json({ erro: 'Não autorizado' }, { status: 401 })

  const url = new URL(request.url)
  const ativa = process.env.PLANILHA_SEMANAL_ATIVA === '1'
  const pedido = url.searchParams.get('modo')
  if (pedido && pedido !== 'simulacao' && pedido !== 'real') return Response.json({ erro: 'modo deve ser simulacao ou real' }, { status: 400 })
  const modo: Modo = (pedido as Modo | null) ?? (ativa ? 'real' : 'simulacao')
  if (modo === 'real' && !ativa) return Response.json({ erro: 'Modo real bloqueado: a rotina ainda não foi ativada (PLANILHA_SEMANAL_ATIVA=1).' }, { status: 403 })

  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { autoRefreshToken: false, persistSession: false } })
  const r = await executarPasso(db, {
    modo,
    dataLista: url.searchParams.get('data') ?? undefined,
    reiniciar: url.searchParams.get('reiniciar') === '1',
  })
  return Response.json(r, { status: r.ok ? 200 : 500 })
}
