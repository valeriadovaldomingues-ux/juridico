'use client'

import { useState, type ComponentProps } from 'react'
import { cn } from '@/lib/utils'
import { TIPO_SOFTWARE } from '@/lib/inpi/software'
import InpiPage from './InpiPage'
import SoftwarePage from './SoftwarePage'

type Props = ComponentProps<typeof InpiPage>

/** Marcas e programas de computador em abas separadas; cada uma só enxerga os seus registros. */
export default function InpiTabs({ initialProcessos, clientes, role }: Props) {
  const [aba, setAba] = useState<'marcas' | 'software'>('marcas')
  const marcas = initialProcessos.filter(p => p.tipo !== TIPO_SOFTWARE)
  const softwares = initialProcessos.filter(p => p.tipo === TIPO_SOFTWARE)
  const botao = (id: typeof aba, rotulo: string) => (
    <button
      type="button" role="tab" aria-selected={aba === id} onClick={() => setAba(id)}
      className={cn('px-4 py-2 text-[13px] font-medium border-b-2 -mb-px', aba === id ? 'border-[#0F3D3E] text-[#0F3D3E]' : 'border-transparent text-[#7a8899] hover:text-[#0f1923]')}
    >
      {rotulo}
    </button>
  )
  return (
    <div className="space-y-4">
      <div role="tablist" className="flex gap-1 border-b border-[#e8edf2]">
        {botao('marcas', 'Marcas')}
        {botao('software', 'Programas de Computador')}
      </div>
      {/* as duas ficam montadas para não perder busca e seleção ao trocar de aba */}
      <div hidden={aba !== 'marcas'}><InpiPage initialProcessos={marcas} clientes={clientes} role={role} /></div>
      <div hidden={aba !== 'software'}><SoftwarePage initialRegistros={softwares} clientes={clientes} role={role} /></div>
    </div>
  )
}
