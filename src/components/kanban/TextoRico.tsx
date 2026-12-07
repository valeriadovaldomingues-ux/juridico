import { partesDoTexto } from '@/lib/kanban/texto-rico'

/** Texto com negrito e links, preservando as quebras de linha. */
export default function TextoRico({ texto, className = '' }: { texto: string; className?: string }) {
  return (
    <div className={`whitespace-pre-wrap break-words [overflow-wrap:anywhere] ${className}`}>
      {partesDoTexto(texto).map((p, i) =>
        p.tipo === 'forte' ? <strong key={i} className="font-semibold">{p.texto}</strong>
        : p.tipo === 'link' ? <a key={i} href={p.href} target="_blank" rel="noopener noreferrer" className="text-[#1d4ed8] underline">{p.texto}</a>
        : <span key={i}>{p.texto}</span>,
      )}
    </div>
  )
}
