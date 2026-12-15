'use client'

import { useDroppable } from '@dnd-kit/core'
import { cn } from '@/lib/utils'
import type { DestinoDeMover } from '@/lib/kanban/mover-varios'

/**
 * Faixa fixa no pé da tela, só enquanto um cartão está sendo arrastado: cada coluna do quadro vira um alvo.
 * Com muitas colunas lado a lado, a de destino costuma ficar fora da tela; assim não é preciso rolar o quadro
 * com o cartão na mão. O id termina em `::faixa`; o resto é o id da coluna, igual ao da própria coluna.
 */
function Alvo({ destino }: { destino: DestinoDeMover }) {
  const { setNodeRef, isOver } = useDroppable({ id: `${destino.valor}::faixa` })
  return (
    <div
      ref={setNodeRef}
      className={cn(
        'rounded-full border px-3 py-1.5 text-[12px] font-semibold whitespace-nowrap transition-colors',
        isOver
          ? 'border-[var(--color-copper)] bg-[var(--color-copper)] text-white'
          : 'border-[var(--color-border)] bg-white text-[var(--color-ink-2)]',
      )}
    >
      {destino.nome}
    </div>
  )
}

export default function FaixaDeDestinos({ visivel, destinos }: { visivel: boolean; destinos: DestinoDeMover[] }) {
  if (!visivel) return null
  return (
    <div
      role="region"
      aria-label="Destinos para soltar o cartão"
      className="fixed inset-x-4 bottom-4 z-50 max-h-[40vh] overflow-y-auto rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface-warm)]/95 p-3 shadow-2xl backdrop-blur"
    >
      <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-[var(--color-ink-3)]">Solte aqui para mover para</p>
      <div className="flex flex-wrap gap-2">
        {destinos.map(d => <Alvo key={d.valor} destino={d} />)}
      </div>
    </div>
  )
}
