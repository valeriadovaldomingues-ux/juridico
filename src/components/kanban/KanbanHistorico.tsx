'use client'

// Frase de cada movimentação do cartão, usada na coluna "Comentários e atividade".

import { ArrowRight } from 'lucide-react'
import type { KanbanHistoricoEntry, KanbanStatus } from '@/types/kanban'
import { STATUS_LABELS } from '@/types/kanban'

const STATUS_COLOR: Record<KanbanStatus, string> = {
  a_fazer:       'bg-slate-100 text-slate-600',
  fazendo:       'bg-blue-50 text-blue-700',
  com_pendencia: 'bg-orange-50 text-orange-700',
  concluido:     'bg-emerald-50 text-emerald-700',
}

function StatusChip({ s }: { s: KanbanStatus }) {
  return (
    <span className={`inline-block px-1.5 py-0.5 rounded text-[10px] font-semibold ${STATUS_COLOR[s]}`}>
      {STATUS_LABELS[s]}
    </span>
  )
}

export function EntryText({ entry }: { entry: KanbanHistoricoEntry }) {
  const autor = entry.usuario?.nome ?? 'Sistema'

  switch (entry.acao) {
    case 'criacao':
      return (
        <span>
          <strong className="font-semibold">{autor}</strong> criou a tarefa
          {entry.para_status && (
            <> com status <StatusChip s={entry.para_status as KanbanStatus} /></>
          )}
          {entry.para_responsavel && (
            <> para <strong className="font-semibold">{entry.para_responsavel.nome}</strong></>
          )}
        </span>
      )

    case 'status':
      return (
        <span>
          <strong className="font-semibold">{autor}</strong> alterou o status
          {entry.de_status && <> de <StatusChip s={entry.de_status as KanbanStatus} /></>}
          {entry.para_status && (
            <> <ArrowRight size={10} className="inline mx-0.5" /> <StatusChip s={entry.para_status as KanbanStatus} /></>
          )}
        </span>
      )

    case 'responsavel': {
      const de   = entry.de_responsavel?.nome  ?? 'Sem responsável'
      const para = entry.para_responsavel?.nome ?? 'Sem responsável'
      return (
        <span>
          <strong className="font-semibold">{autor}</strong> alterou o responsável de{' '}
          <span className="font-medium text-[#374151]">{de}</span>
          {' '}<ArrowRight size={10} className="inline mx-0.5" />{' '}
          <span className="font-medium text-[#374151]">{para}</span>
        </span>
      )
    }

    case 'status_responsavel': {
      const para = entry.para_responsavel?.nome ?? 'Sem responsável'
      return (
        <span>
          <strong className="font-semibold">{autor}</strong> moveu para{' '}
          {entry.para_status && <StatusChip s={entry.para_status as KanbanStatus} />}
          {' '}e transferiu para <span className="font-medium text-[#374151]">{para}</span>
        </span>
      )
    }

    case 'edicao':
      return (
        <span>
          <strong className="font-semibold">{autor}</strong> editou os dados da tarefa
        </span>
      )

    default:
      return (
        <span>
          <strong className="font-semibold">{autor}</strong> atualizou a tarefa
        </span>
      )
  }
}
