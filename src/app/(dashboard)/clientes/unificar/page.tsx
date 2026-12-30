import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import { requireRole } from '@/lib/auth/guards'
import { PAPEIS_UNIFICACAO } from '@/lib/clientes/unificacao'
import UnificarClientes from './UnificarClientes'

// Junta dois cadastros do mesmo cliente. Sócio e equipe jurídica.
export default async function UnificarClientesPage() {
  await requireRole(PAPEIS_UNIFICACAO)
  return (
    <div className="internal-page space-y-5 max-w-3xl">
      <div className="flex items-center gap-3">
        <Link href="/clientes" className="flex items-center gap-1.5 text-[13px] text-[#6b7280] hover:text-[#1a1d23]"><ArrowLeft size={14} /> Contatos</Link>
        <span className="text-[#d1d5db]">/</span>
        <h1 className="text-[22px] font-semibold text-[#0f1923] tracking-tight">Unificar cadastros</h1>
      </div>
      <p className="text-[13px] text-[#6b7280]">
        Escolha o cadastro que fica e o que sai. Você vê o resumo antes; nada muda até confirmar. O que sai é arquivado, não apagado, e dá para desfazer.
      </p>
      <UnificarClientes />
    </div>
  )
}
