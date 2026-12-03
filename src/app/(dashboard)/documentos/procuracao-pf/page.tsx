import { requireRole } from '@/lib/auth/guards'
import ProcuracaoPFPage from './ProcuracaoPFPage'

export default async function ProcuracaoPFRoute() {
  await requireRole(['advogado', 'gerente', 'socio'])
  return <ProcuracaoPFPage />
}
