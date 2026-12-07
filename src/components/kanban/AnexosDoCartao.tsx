'use client'

import { useRef } from 'react'
import { Link2, Loader2, Paperclip, Trash2 } from 'lucide-react'
import type { Anexo } from '@/lib/kanban/conversa-tipos'
import { quando } from './ConversaDoCartao'

const tamanhoLegivel = (b: number | null) =>
  b == null ? '' : b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1024 / 1024).toFixed(1).replace('.', ',')} MB`

interface Props {
  taskId:   string
  anexos:   Anexo[]
  eu:       { id: string; role: string } | null
  enviando: string
  aviso:    string
  onEnviar: (arquivos: File[]) => void
  onApagar: (anexo: Anexo) => void
}

export default function AnexosDoCartao({ taskId, anexos, eu, enviando, aviso, onEnviar, onApagar }: Props) {
  const input = useRef<HTMLInputElement>(null)
  return (
    <section aria-label="Anexos">
      <div className="flex items-center justify-between mb-2">
        <h3 className="flex items-center gap-2 text-[13px] font-bold text-[#172b4d]"><Paperclip size={15} /> Anexos</h3>
        <button type="button" onClick={() => input.current?.click()} disabled={!!enviando} className="text-[12px] font-medium text-[#44546f] border border-[#d5d9e0] rounded-lg px-2.5 py-1.5 hover:bg-[#f9fafb] disabled:opacity-50">
          Adicionar
        </button>
        <input
          ref={input} type="file" multiple className="hidden" aria-label="Escolher arquivos para anexar"
          onChange={e => { const f = Array.from(e.target.files ?? []); e.target.value = ''; if (f.length) onEnviar(f) }}
        />
      </div>
      {enviando && <p className="flex items-center gap-2 text-[12px] text-[#44546f]"><Loader2 size={13} className="animate-spin" /> Enviando {enviando}…</p>}
      {aviso && <p role="alert" className="text-[12px] text-red-600">{aviso}</p>}
      {anexos.length === 0 && !enviando && <p className="text-[12px] text-[#9ca3af]">Nenhum anexo.</p>}
      <ul className="space-y-1.5">
        {anexos.map(a => (
          <li key={a.id} className="flex items-center gap-2 rounded-xl border border-[#e2e5ea] px-3 py-2">
            {a.temArquivo ? <Paperclip size={14} className="shrink-0 text-[#9ca3af]" /> : <Link2 size={14} className="shrink-0 text-[#9ca3af]" />}
            <div className="min-w-0 flex-1">
              <a href={`/api/kanban-tasks/${taskId}/anexos/${a.id}`} target="_blank" rel="noopener noreferrer" className="block truncate text-[13px] font-medium text-[#172b4d] hover:underline">
                {a.nome}
              </a>
              <p className="text-[11px] text-[#9ca3af]">
                {[a.autor_nome, quando(a.criado_em), tamanhoLegivel(a.tamanho), a.temArquivo ? '' : 'link'].filter(Boolean).join(' · ')}
              </p>
            </div>
            {a.origem === 'pedv' && eu && (a.autor_id === eu.id || eu.role === 'socio') && (
              <button type="button" onClick={() => onApagar(a)} aria-label={`Apagar ${a.nome}`} className="text-[#9ca3af] hover:text-red-600"><Trash2 size={14} /></button>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}
