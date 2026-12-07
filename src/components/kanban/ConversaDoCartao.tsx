'use client'

// Coluna da direita do cartão, como no Trello: caixa de comentário em cima e, abaixo, comentários e atividade misturados.
import { useState } from 'react'
import { Loader2, MessageSquare, Trash2 } from 'lucide-react'
import type { KanbanHistoricoEntry } from '@/types/kanban'
import type { Comentario } from '@/lib/kanban/conversa-tipos'
import { EntryText } from './KanbanHistorico'
import TextoRico from './TextoRico'

export const iniciais = (nome: string) => {
  const p = nome.trim().split(/\s+/).filter(x => x.length > 2)
  return ((p[0]?.[0] ?? '?') + (p.length > 1 ? p[p.length - 1][0] : '')).toUpperCase()
}

export const quando = (iso: string) =>
  new Date(iso).toLocaleString('pt-BR', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })

function Avatar({ nome }: { nome: string }) {
  return (
    <span aria-hidden className="w-8 h-8 shrink-0 rounded-full bg-[#0F3D3E] text-white text-[11px] font-bold flex items-center justify-center">
      {iniciais(nome)}
    </span>
  )
}

type Item = { tipo: 'comentario'; em: string; c: Comentario } | { tipo: 'atividade'; em: string; a: KanbanHistoricoEntry }

interface Props {
  comentarios: Comentario[]
  atividade:   KanbanHistoricoEntry[]
  eu:          { id: string; role: string } | null
  carregando:  boolean
  aviso:       string
  onComentar:  (texto: string) => Promise<boolean>
  onApagar:    (id: string) => void
}

export default function ConversaDoCartao({ comentarios, atividade, eu, carregando, aviso, onComentar, onApagar }: Props) {
  const [texto, setTexto] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [comDetalhes, setComDetalhes] = useState(true)

  const itens: Item[] = [
    ...comentarios.map(c => ({ tipo: 'comentario' as const, em: c.criado_em, c })),
    ...(comDetalhes ? atividade.map(a => ({ tipo: 'atividade' as const, em: a.created_at, a })) : []),
  ].sort((x, y) => new Date(y.em).getTime() - new Date(x.em).getTime())

  async function enviar() {
    if (!texto.trim() || enviando) return
    setEnviando(true)
    if (await onComentar(texto)) setTexto('')
    setEnviando(false)
  }

  return (
    <section aria-label="Comentários e atividade">
      <div className="flex items-center justify-between gap-2 mb-3">
        <h3 className="flex items-center gap-2 text-[13px] font-bold text-[#172b4d]">
          <MessageSquare size={15} /> Comentários e atividade
        </h3>
        <button type="button" onClick={() => setComDetalhes(v => !v)} className="text-[12px] font-medium text-[#44546f] border border-[#d5d9e0] bg-white rounded-lg px-2.5 py-1.5 hover:bg-[#f9fafb]">
          {comDetalhes ? 'Ocultar detalhes' : 'Mostrar detalhes'}
        </button>
      </div>

      <textarea
        value={texto}
        onChange={e => setTexto(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); void enviar() } }}
        rows={texto ? 4 : 1}
        placeholder="Escrever um comentário…"
        aria-label="Escrever um comentário"
        className="w-full resize-y rounded-xl border border-[#d5d9e0] bg-white px-3 py-2.5 text-[13px] text-[#172b4d] outline-none focus:border-[#145A5B]"
      />
      {texto.trim() && (
        <button type="button" onClick={() => void enviar()} disabled={enviando} className="mt-2 inline-flex items-center gap-2 rounded-lg bg-[#0F3D3E] px-3 py-1.5 text-[12px] font-semibold text-white disabled:opacity-50">
          {enviando && <Loader2 size={12} className="animate-spin" />} Comentar
        </button>
      )}
      {aviso && <p role="alert" className="mt-2 text-[12px] text-red-600">{aviso}</p>}

      {carregando && <p className="mt-4 flex items-center gap-2 text-[12px] text-[#9ca3af]"><Loader2 size={13} className="animate-spin" /> Carregando…</p>}
      {!carregando && itens.length === 0 && <p className="mt-4 text-[12px] text-[#9ca3af]">Nada por aqui ainda.</p>}

      <ul className="mt-4 space-y-4">
        {itens.map(item => item.tipo === 'comentario' ? (
          <li key={`c${item.c.id}`} className="flex gap-2.5">
            <Avatar nome={item.c.autor_nome} />
            <div className="min-w-0 flex-1">
              <p className="text-[12px] text-[#44546f]">
                <strong className="font-semibold text-[#172b4d]">{item.c.autor_nome}</strong>{' '}
                <span className="text-[11px]">{quando(item.c.criado_em)}{item.c.origem === 'trello' ? ' · do Trello' : ''}</span>
              </p>
              <div className="mt-1 rounded-xl border border-[#e2e5ea] bg-white px-3 py-2">
                <TextoRico texto={item.c.texto} className="text-[13px] leading-relaxed text-[#172b4d]" />
              </div>
              {item.c.origem === 'pedv' && eu && (item.c.autor_id === eu.id || eu.role === 'socio') && (
                <button type="button" onClick={() => onApagar(item.c.id)} className="mt-1 inline-flex items-center gap-1 text-[11px] text-[#9ca3af] hover:text-red-600">
                  <Trash2 size={11} /> Apagar
                </button>
              )}
            </div>
          </li>
        ) : (
          <li key={`a${item.a.id}`} className="flex gap-2.5">
            <Avatar nome={item.a.usuario?.nome ?? 'Sistema'} />
            <div className="min-w-0 text-[12px] leading-snug text-[#44546f]">
              <p><EntryText entry={item.a} /></p>
              <p className="mt-0.5 text-[11px] text-[#9ca3af]">{quando(item.a.created_at)}</p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}
