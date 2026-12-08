import { NextRequest, NextResponse } from 'next/server'
import { apiGuard } from '@/lib/auth/api-guard'
import { createClient } from '@/lib/supabase/server'
import type { UserRole } from '@/types'

const ALLOWED: UserRole[] = ['estagiario', 'administrativo', 'advogado', 'gerente', 'socio']

export async function GET(req: NextRequest) {
  const auth = await apiGuard(ALLOWED)
  if (auth instanceof NextResponse) return auth

  const q = req.nextUrl.searchParams.get('q')?.trim().slice(0, 100) ?? ''
  if (q.length < 2) return NextResponse.json([])

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('processos_sugestoes_nomes', { q, lim: 8 })
  if (error) {
    console.error('[sugestoes processos]', error.message)
    return NextResponse.json({ error: 'Erro ao buscar sugestões' }, { status: 500 })
  }
  return NextResponse.json(data ?? [])
}
