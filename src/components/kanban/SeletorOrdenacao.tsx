'use client'

import { ArrowUpDown } from 'lucide-react'
import { cn } from '@/lib/utils'
import { OPCOES_ORDENACAO, type Ordenacao } from '@/lib/kanban/ordenacao'

export default function SeletorOrdenacao({ valor, onChange, titulo, className }: { valor: Ordenacao; onChange: (v: Ordenacao) => void; titulo: string; className?: string }) {
  return (
    <label className={cn('flex items-center gap-1 min-w-0 text-[11px] text-[var(--color-ink-3)]', className)} title={titulo}>
      <ArrowUpDown size={11} className={cn('shrink-0', valor !== 'manual' && 'text-[var(--color-petrol)]')} />
      <select
        aria-label={titulo}
        value={valor}
        onChange={e => onChange(e.target.value as Ordenacao)}
        className={cn('min-w-0 max-w-full bg-transparent outline-none cursor-pointer truncate', valor !== 'manual' && 'font-semibold text-[var(--color-petrol)]')}
      >
        {OPCOES_ORDENACAO.map(o => <option key={o.valor} value={o.valor}>{o.rotulo}</option>)}
      </select>
    </label>
  )
}
