import { cn } from '@/lib/utils'
import { corDaEtiqueta } from '@/lib/kanban/etiquetas'

/** Selo colorido da etiqueta. Sem nome, vira só a barrinha de cor (como no Trello). */
export default function EtiquetaChip({ nome, cor, className }: { nome: string; cor: string; className?: string }) {
  const c = corDaEtiqueta(cor)
  return (
    <span
      title={nome || c.rotulo}
      className={cn(
        'inline-flex items-center rounded-md text-[10px] font-semibold leading-none max-w-full',
        nome ? 'px-1.5 py-1' : 'h-2 w-9',
        c.classes,
        className,
      )}
    >
      {nome && <span className="truncate">{nome}</span>}
    </span>
  )
}
