// Contexto comum das rotas de consultorias: equipe ativa (todos os papéis internos), nome de quem age e acesso de servidor.
import { NextResponse } from 'next/server'
import { apiGuard } from '@/lib/auth/api-guard'
import { createServiceClient } from '@/lib/supabase/service'
import type { Db, Falha, Quem, Storage } from '@/lib/kanban/conversa'
import type { UserRole } from '@/types'
import { BUCKET_CONSULTORIAS } from './servidor'

// Aberto a toda a equipe do escritório, a pedido da Valéria em 10/12/2026 (a Débora lança as consultorias).
export const EQUIPE_CONSULTORIAS: UserRole[] = ['estagiario', 'comercial', 'administrativo', 'advogado', 'gerente', 'socio']

export async function contextoDeConsultorias(): Promise<NextResponse | { db: Db; storage: Storage; quem: Quem }> {
  const auth = await apiGuard(EQUIPE_CONSULTORIAS)
  if (auth instanceof NextResponse) return auth
  const servico = createServiceClient()
  const { data } = await servico.from('profiles').select('nome').eq('id', auth.userId).maybeSingle()
  return {
    db: servico as unknown as Db,
    storage: servico.storage.from(BUCKET_CONSULTORIAS) as unknown as Storage,
    quem: { id: auth.userId, role: auth.role, nome: (data?.nome as string | undefined) ?? 'Equipe' },
  }
}

export const responderFalha = (f: Falha) => NextResponse.json({ error: f.erro }, { status: f.status })

export function erroInterno(onde: string, e: unknown) {
  console.error(`[consultorias/${onde}]`, e instanceof Error ? e.message : e)
  return NextResponse.json({ error: 'Não foi possível concluir. Tente de novo.' }, { status: 500 })
}
