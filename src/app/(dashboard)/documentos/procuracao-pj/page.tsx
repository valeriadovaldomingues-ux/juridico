import { requireRole } from '@/lib/auth/guards'
import ProcuracaoPJPage from './ProcuracaoPJPage'

export default async function ProcuracaoPJRoute() {
  await requireRole(['advogado', 'gerente', 'socio'])
  return <ProcuracaoPJPage />
}
