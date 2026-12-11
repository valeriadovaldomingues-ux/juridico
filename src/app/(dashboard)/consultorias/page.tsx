import { requireRole } from '@/lib/auth/guards'
import { createClient } from '@/lib/supabase/server'
import { createServiceClient } from '@/lib/supabase/service'
import { listarConsultorias } from '@/lib/consultorias/servidor'
import { EQUIPE_CONSULTORIAS } from '@/lib/consultorias/contexto'
import type { Db } from '@/lib/kanban/conversa'
import ConsultoriasPage from './ConsultoriasPage'

export const metadata = { title: 'Consultorias — PEDV' }

export default async function Page() {
  await requireRole(EQUIPE_CONSULTORIAS)
  const supabase = await createClient()
  const [consultorias, { data: equipe }] = await Promise.all([
    listarConsultorias(createServiceClient() as unknown as Db, { incluirArquivadas: true }),
    supabase.rpc('perfis_equipe'),
  ])
  return (
    <div className="internal-page">
      <ConsultoriasPage
        consultorias={consultorias}
        equipe={((equipe ?? []) as Array<{ id: string; nome: string }>).map(p => ({ id: p.id, nome: p.nome }))}
      />
    </div>
  )
}
