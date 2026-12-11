import { notFound } from 'next/navigation'
import { requireRole } from '@/lib/auth/guards'
import { createClient } from '@/lib/supabase/server'
import { createServiceClient } from '@/lib/supabase/service'
import { obterConsultoria } from '@/lib/consultorias/servidor'
import { EQUIPE_CONSULTORIAS } from '@/lib/consultorias/contexto'
import type { Db } from '@/lib/kanban/conversa'
import ConsultoriaDetalhe from './ConsultoriaDetalhe'

export const metadata = { title: 'Consultoria — PEDV' }

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { profile, userId } = await requireRole(EQUIPE_CONSULTORIAS)
  const { id } = await params
  const supabase = await createClient()
  const [consultoria, { data: equipe }] = await Promise.all([
    /^[0-9a-f-]{36}$/i.test(id) ? obterConsultoria(createServiceClient() as unknown as Db, id) : Promise.resolve(null),
    supabase.rpc('perfis_equipe'),
  ])
  if (!consultoria) notFound()
  return (
    <div className="internal-page">
      <ConsultoriaDetalhe
        consultoria={consultoria}
        equipe={((equipe ?? []) as Array<{ id: string; nome: string }>).map(p => ({ id: p.id, nome: p.nome }))}
        eu={{ id: userId, role: profile.role }}
      />
    </div>
  )
}
