'use client'

import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import {
  Calendar, AlertTriangle, ExternalLink, Newspaper,
  GripVertical, Trash2, Pencil, Clock, Archive, AlignLeft, MessageSquare, Paperclip,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import type { KanbanTask, KanbanStatus } from '@/types/kanban'
import { PRIORIDADE_CFG, STATUS_ORDER, STATUS_LABELS } from '@/types/kanban'
import { getTaskSLABadge } from '@/lib/kanban-sla'
import { confirmarExclusao } from '@/lib/kanban/confirmar-exclusao'
import EtiquetaChip from './EtiquetaChip'

function todayISO() { return new Date().toISOString().slice(0, 10) }
function fmtDate(iso: string) {
  const [y, m, d] = iso.slice(0, 10).split('-')
  return `${d}/${m}/${y}`
}

interface Props {
  task:             KanbanTask
  userColor:        string
  showResponsavel?: boolean
  onEdit:           (task: KanbanTask) => void
  onDelete:         (id: string) => void
  onArchive?:       (id: string) => void  // só aparece em cards concluídos
  onStatusChange?:  (task: KanbanTask, status: KanbanStatus) => void  // mostra o status no card e permite trocá-lo
  /** Modo "selecionar cartões": o cartão ganha uma caixinha, o clique marca e o arraste fica desligado. */
  selecao?:         { marcado: boolean; onAlternar: () => void }
}

export default function KanbanCard({ task, userColor, showResponsavel, onEdit, onDelete, onArchive, onStatusChange, selecao }: Props) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: task.id, disabled: !!selecao })

  const style: React.CSSProperties = {
    transform:   CSS.Transform.toString(transform),
    transition,
    borderLeftColor: userColor,
  }

  const today     = todayISO()
  const vencido   = !!task.data && task.data < today && task.status !== 'concluido'
  const venceHoje = task.data === today && task.status !== 'concluido'
  const pri       = PRIORIDADE_CFG[task.prioridade]
  const sla       = getTaskSLABadge(task)
  // Como no Trello: o título aparece inteiro e o número do processo só se repete se não estiver nele.
  const numeroProcesso = task.numero_processo || task.processo?.numero_processo
  const mostrarNumero  = !!numeroProcesso && !task.titulo.includes(numeroProcesso)
  const descricao      = task.descricao?.trim()
  const nComentarios   = task.kanban_comentarios?.[0]?.count ?? 0
  const nAnexos        = task.kanban_anexos?.[0]?.count ?? 0
  const etiquetas      = (task.kanban_cartao_etiquetas ?? []).flatMap(x => (x.etiqueta ? [x.etiqueta] : []))

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...attributes}
      {...listeners}
      onClick={selecao ? e => {
        // botões, o seletor de status e a própria caixinha cuidam de si
        if ((e.target as HTMLElement).closest('button, select, a, input')) return
        selecao.onAlternar()
      } : undefined}
      className={cn(
        'group relative bg-[var(--color-surface)] rounded-xl border border-l-4 select-none',
        'transition-shadow duration-150',
        selecao ? 'cursor-pointer' : 'cursor-grab active:cursor-grabbing',
        selecao?.marcado && 'ring-2 ring-[var(--color-copper)] bg-[var(--color-surface-warm)]',
        isDragging
          ? 'opacity-40 shadow-xl border-[var(--color-border)]'
          : 'shadow-[0_8px_24px_rgba(13,34,53,0.055)] hover:shadow-[0_14px_34px_rgba(13,34,53,0.09)] border-[var(--color-border)]',
        // SLA sobrescreve borda se tiver status ativo
        sla.borderCls
          ? sla.borderCls
          : vencido
            ? '!border-l-red-400'
            : venceHoje
              ? '!border-l-orange-400'
              : '',
      )}
    >
      {/* Indicador visual de que o card inteiro é arrastável (o card todo já
          carrega os listeners de drag — antes só essa faixinha de 20px
          respondia, e ficava invisível até passar o mouse, então quase
          ninguém conseguia arrastar clicando no corpo do card). */}
      <div className="absolute left-0 top-0 bottom-0 w-5 flex items-center justify-center pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity">
        <GripVertical size={13} className="text-[var(--color-ink-3)]" />
      </div>

      <div className="pl-5 pr-3 py-3 space-y-2">

        {/* Etiquetas de cor (como no Trello, acima de tudo) */}
        {etiquetas.length > 0 && (
          <div className="flex flex-wrap gap-1" aria-label="Etiquetas">
            {etiquetas.map(e => <EtiquetaChip key={e.id} nome={e.nome} cor={e.cor} />)}
          </div>
        )}

        {/* Badges superiores */}
        <div className="flex items-center gap-1.5 flex-wrap">
          {selecao && (
            <input
              type="checkbox"
              checked={selecao.marcado}
              onChange={selecao.onAlternar}
              aria-label={`Selecionar o cartão ${task.titulo}`}
              className="h-4 w-4 rounded border-[var(--color-border)] accent-[#0F3D3E] cursor-pointer"
            />
          )}
          {onStatusChange && (
            <select
              value={task.status}
              onChange={e => onStatusChange(task, e.target.value as KanbanStatus)}
              onPointerDown={e => e.stopPropagation()}
              title="Mudar o status do card"
              className={cn(
                'text-[9px] font-semibold rounded-full px-1.5 py-0.5 border-0 outline-none cursor-pointer ring-1',
                task.status === 'concluido'     ? 'bg-emerald-50 text-emerald-700 ring-emerald-200'
                : task.status === 'fazendo'      ? 'bg-sky-50 text-sky-700 ring-sky-200'
                : task.status === 'com_pendencia' ? 'bg-amber-50 text-amber-700 ring-amber-200'
                : 'bg-zinc-100 text-zinc-600 ring-zinc-200',
              )}
            >
              {STATUS_ORDER.map(st => <option key={st} value={st}>{STATUS_LABELS[st]}</option>)}
            </select>
          )}
          {task.categoria && (
            <span className="inline-flex items-center gap-1 text-[9px] font-semibold uppercase tracking-wide text-[var(--color-copper)] bg-[var(--color-surface-warm)] px-1.5 py-0.5 rounded-full ring-1 ring-[var(--color-copper)]/30">
              {task.categoria === 'inicial' ? 'Inicial' : 'Despacho'}
            </span>
          )}
          {task.origem === 'publicacao' && (
            <span className="inline-flex items-center gap-1 text-[9px] font-semibold text-violet-700 bg-violet-50 px-1.5 py-0.5 rounded-full ring-1 ring-violet-200">
              <Newspaper size={8} /> Publicação
            </span>
          )}
          <span className={cn('inline-flex items-center gap-1 text-[9px] font-semibold px-1.5 py-0.5 rounded-full', pri.bg, pri.text)}>
            <span className={cn('w-1.5 h-1.5 rounded-full shrink-0', pri.dot)} />
            {pri.label}
          </span>
          {/* Badge SLA */}
          {sla.show && (
            <span className={cn(
              'inline-flex items-center gap-1 text-[9px] font-semibold px-1.5 py-0.5 rounded-full',
              sla.badgeCls,
            )}>
              <AlertTriangle size={8} />
              {sla.label}
            </span>
          )}
        </div>

        {/* Título */}
        <p className="text-[13px] font-medium text-[var(--color-ink)] leading-snug break-words">
          {task.titulo}
        </p>

        {/* Processo / partes */}
        {(mostrarNumero || task.partes_resumidas || task.processo?.titulo) && (
          <div className="space-y-0.5">
            {mostrarNumero && (
              <p className="text-[10px] font-mono text-[var(--color-ink-3)] break-all">{numeroProcesso}</p>
            )}
            {task.partes_resumidas && (
              <p className="text-[11px] text-[var(--color-ink-2)] break-words">{task.partes_resumidas}</p>
            )}
            {!task.partes_resumidas && task.processo?.titulo && task.processo.titulo !== task.titulo && (
              <p className="text-[11px] text-[var(--color-ink-2)] break-words">{task.processo.titulo}</p>
            )}
          </div>
        )}

        {/* Pendência */}
        {task.status === 'com_pendencia' && task.pendencia_motivo && (
          <div className="flex items-start gap-1.5 bg-orange-50 rounded-lg px-2 py-1.5">
            <AlertTriangle size={10} className="text-orange-500 mt-0.5 shrink-0" />
            <p className="text-[10px] text-orange-700 leading-relaxed">{task.pendencia_motivo}</p>
          </div>
        )}

        {/* Prazo e sinais do cartão (como os selos do Trello) */}
        {(task.data || descricao || nComentarios > 0 || nAnexos > 0) && (
          <div className="flex items-center gap-2 flex-wrap">
            {task.data && (
              <span className={cn(
                'inline-flex items-center gap-1.5 text-[11px] font-medium rounded-md px-2 py-0.5',
                vencido   ? 'bg-red-50 text-red-600'       :
                venceHoje ? 'bg-orange-50 text-orange-600' :
                            'bg-[var(--color-surface-warm)] text-[var(--color-ink-2)]',
              )}>
                {vencido ? <AlertTriangle size={11} /> : <Calendar size={11} />}
                {vencido ? 'Vencido · ' : venceHoje ? 'Hoje · ' : ''}
                {fmtDate(task.data)}
              </span>
            )}
            {descricao && (
              <span title={descricao.slice(0, 800)} aria-label="Cartão com descrição" className="inline-flex items-center text-[var(--color-ink-3)]">
                <AlignLeft size={13} />
              </span>
            )}
            {nComentarios > 0 && (
              <span title={`${nComentarios} comentário(s)`} className="inline-flex items-center gap-1 text-[11px] text-[var(--color-ink-3)]">
                <MessageSquare size={13} /> {nComentarios}
              </span>
            )}
            {nAnexos > 0 && (
              <span title={`${nAnexos} anexo(s)`} className="inline-flex items-center gap-1 text-[11px] text-[var(--color-ink-3)]">
                <Paperclip size={13} /> {nAnexos}
              </span>
            )}
          </div>
        )}

        {/* Concluído em */}
        {task.status === 'concluido' && task.concluido_em && (
          <div className="flex items-center gap-1.5 text-[10px] text-[#9ca3af]">
            <Clock size={9} />
            Concluído {fmtDate(task.concluido_em)}
          </div>
        )}

        {/* Responsável — visível no modo Geral */}
        {showResponsavel && task.responsavel && (
          <div className="flex items-center gap-1.5">
            <div
              className="w-4 h-4 rounded-full flex items-center justify-center text-white text-[8px] font-bold shrink-0"
              style={{ background: task.responsavel.cor_kanban ?? '#9ca3af' }}
            >
              {task.responsavel.nome.slice(0, 2).toUpperCase()}
            </div>
            <span className="text-[10px] text-[var(--color-ink-2)] truncate">{task.responsavel.nome}</span>
          </div>
        )}

        {/* Ações */}
        <div className="flex items-center justify-between pt-1 border-t border-[var(--color-border)]">
          <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
            <button
              onClick={() => onEdit(task)}
              className="w-6 h-6 flex items-center justify-center rounded-lg hover:bg-[var(--color-petrol-light)] text-[var(--color-ink-3)] hover:text-[var(--color-petrol)] transition-colors"
            >
              <Pencil size={11} />
            </button>
            {task.publicacao_id && (
              <button
                title="Ver publicação"
                onClick={() => window.open('/publicacoes', '_blank')}
                className="w-6 h-6 flex items-center justify-center rounded-lg hover:bg-violet-50 text-[#9ca3af] hover:text-violet-600 transition-colors"
              >
                <ExternalLink size={11} />
              </button>
            )}
            {onArchive && task.status === 'concluido' && (
              <button
                title="Arquivar (sai do quadro; fica em &quot;Ver arquivadas&quot;)"
                onClick={() => onArchive(task.id)}
                className="w-6 h-6 flex items-center justify-center rounded-lg hover:bg-emerald-50 text-[#9ca3af] hover:text-emerald-600 transition-colors"
              >
                <Archive size={11} />
              </button>
            )}
            <button
              title="Excluir (apaga de vez, não dá para desfazer)"
              aria-label="Excluir card"
              onClick={() => {
                if (confirmarExclusao(task.titulo ?? '', typeof window === 'undefined' ? undefined : window.confirm.bind(window))) onDelete(task.id)
              }}
              className="w-6 h-6 flex items-center justify-center rounded-lg hover:bg-red-50 text-[#9ca3af] hover:text-red-500 transition-colors"
            >
              <Trash2 size={11} />
            </button>
          </div>
          {task.area_juridica && (
            <span className="text-[9px] text-[var(--color-ink-3)] truncate max-w-[80px]">{task.area_juridica}</span>
          )}
        </div>
      </div>
    </div>
  )
}
