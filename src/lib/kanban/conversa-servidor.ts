// Contexto comum das rotas de comentários e anexos: equipe ativa, nome de quem está agindo e acesso de servidor.
import { NextResponse } from 'next/server'
import { apiGuard } from '@/lib/auth/api-guard'
import { createServiceClient } from '@/lib/supabase/service'
import type { UserRole } from '@/types'
import { BUCKET_ANEXOS, type Db, type Falha, type Quem, type Storage } from './conversa'

const EQUIPE: UserRole[] = ['estagiario', 'comercial', 'administrativo', 'advogado', 'gerente', 'socio']

export async function contextoDaConversa(): Promise<NextResponse | { db: Db; storage: Storage; quem: Quem }> {
  const auth = await apiGuard(EQUIPE)
  if (auth instanceof NextResponse) return auth
  const servico = createServiceClient()
  const { data } = await servico.from('profiles').select('nome').eq('id', auth.userId).maybeSingle()
  return {
    db: servico as unknown as Db,
    storage: servico.storage.from(BUCKET_ANEXOS) as unknown as Storage,
    quem: { id: auth.userId, role: auth.role, nome: (data?.nome as string | undefined) ?? 'Equipe' },
  }
}

export const responderFalha = (f: Falha) => NextResponse.json({ error: f.erro }, { status: f.status })

export function erroInterno(onde: string, e: unknown) {
  console.error(`[kanban/${onde}]`, e instanceof Error ? e.message : e)
  return NextResponse.json({ error: 'Não foi possível concluir. Tente de novo.' }, { status: 500 })
}
