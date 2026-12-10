'use client'

import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import {
  DndContext, DragEndEvent, DragOverlay, DragStartEvent,
  PointerSensor, useSensor, useSensors,
} from '@dnd-kit/core'
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { useDroppable } from '@dnd-kit/core'
import { Plus, Archive, Pencil } from 'lucide-react'
import { cn } from '@/lib/utils'
import KanbanCard from './KanbanCard'
import SeletorOrdenacao from './SeletorOrdenacao'
import { AVISO_COLUNA_ORDENADA, gravarPreferencia, lerPreferencia, ordenarCartoes, type Ordenacao } from '@/lib/kanban/ordenacao'
import type { KanbanTask, KanbanStatus, KanbanProfile } from '@/types/kanban'
import { compararTarefas, getPersonalColumns, salvarOrdens } from '@/lib/kanban.service'
import { aplicarOrdens, calcularOrdens } from '@/lib/kanban/mover'
import { sobOPonteiro } from '@/lib/kanban/colisao'
import { LIMITE_NOME_COLUNA, limparNomeDaColuna, nomesDasColunas } from '@/lib/kanban/colunas-pessoais'
import { STATUS_LABELS } from '@/types/kanban'

// ─── Paleta das colunas ───────────────────────────────────────────────────────
const COL_PALETTE: Record<KanbanStatus, {
  header: string; dot: string; ring: string; dropBg: string; emptyBorder: string
}> = {
  a_fazer:       { header: 'text-slate-600',   dot: 'bg-slate-400',   ring: 'ring-slate-200',   dropBg: 'bg-slate-50/80',   emptyBorder: 'border-slate-200'  },
  fazendo:       { header: 'text-blue-700',    dot: 'bg-blue-500',    ring: 'ring-blue-200',    dropBg: 'bg-blue-50/60',    emptyBorder: 'border-blue-200'   },
  com_pendencia: { header: 'text-orange-700',  dot: 'bg-orange-500',  ring: 'ring-orange-200',  dropBg: 'bg-orange-50/60',  emptyBorder: 'border-orange-200' },
  concluido:     { header: 'text-emerald-700', dot: 'bg-emerald-500', ring: 'ring-emerald-200', dropBg: 'bg-emerald-50/60', emptyBorder: 'border-emerald-200'},
}

// O navegador não avisa a própria aba quando o localStorage muda; a leitura inicial basta.
const semAssinatura = () => () => {}

// ─── Coluna droppable ─────────────────────────────────────────────────────────
function PersonalColumn({
  status, label, tasks, userColor, onEdit, onDelete, onArchive, onAddTask, onRename,
}: {
  status:    KanbanStatus
  label:     string
  onRename:  (status: KanbanStatus, nome: string | null) => void
  tasks:     KanbanTask[]
  userColor: string
  onEdit:    (t: KanbanTask) => void
  onDelete:  (id: string) => void
  onArchive?: (ids: string[]) => void
  onAddTask: (status: KanbanStatus) => void
}) {
  const { setNodeRef, isOver } = useDroppable({ id: `personal::${status}` })
  const pal = COL_PALETTE[status]

  // Renomear a coluna (só para quem está logado). Enter ou sair do campo grava; Esc cancela; vazio volta ao nome original.
  const [editando, setEditando] = useState(false)
  const [rascunho, setRascunho] = useState('')
  const cancelou = useRef(false)
  const abrirEdicao = () => { cancelou.current = false; setRascunho(label); setEditando(true) }
  const concluirEdicao = () => {
    if (cancelou.current) { setEditando(false); return }
    setEditando(false)
    const novo = limparNomeDaColuna(rascunho)
    // Nome igual ao original (ou apagado) = sem nome próprio.
    const proprio = novo && novo !== STATUS_LABELS[status] ? novo : null
    if ((proprio ?? STATUS_LABELS[status]) !== label) onRename(status, proprio)
  }

  return (
    <div className="flex flex-col w-[280px] min-w-[280px]">
      {/* Cabeçalho */}
      <div className="flex items-center gap-2 mb-3 px-1">
        <span className={cn('w-2.5 h-2.5 rounded-full shrink-0', pal.dot)} />
        {editando ? (
          <input
            autoFocus
            value={rascunho}
            maxLength={LIMITE_NOME_COLUNA}
            onChange={e => setRascunho(e.target.value)}
            onBlur={concluirEdicao}
            onKeyDown={e => {
              if (e.key === 'Enter') e.currentTarget.blur()
              if (e.key === 'Escape') { cancelou.current = true; e.currentTarget.blur() }
            }}
            placeholder={STATUS_LABELS[status]}
            aria-label={`Nome da coluna ${STATUS_LABELS[status]}`}
            title="Enter grava · Esc cancela · deixe vazio para voltar ao nome original"
            className={cn('min-w-0 flex-1 rounded-md border border-[var(--color-border)] bg-white px-1.5 py-0.5 text-[11px] font-bold uppercase tracking-wider outline-none focus:ring-2', pal.header, pal.ring)}
          />
        ) : (
          <>
            <span className={cn('text-[11px] font-bold uppercase tracking-wider truncate', pal.header)} title={label}>
              {label}
            </span>
            <button
              type="button"
              onClick={abrirEdicao}
              title="Mudar o nome desta coluna (só no seu quadro)"
              aria-label={`Mudar o nome da coluna ${label}`}
              className="w-5 h-5 flex items-center justify-center rounded-md text-[#c5cdd8] hover:text-[#374151] hover:bg-[#f3f4f6] transition-colors shrink-0"
            >
              <Pencil size={10} />
            </button>
            <span className="flex-1" />
          </>
        )}
        {onArchive && status === 'concluido' && tasks.length > 0 && (
          <button
            onClick={() => {
              if (window.confirm(`Arquivar ${tasks.length} card${tasks.length > 1 ? 's' : ''} concluído${tasks.length > 1 ? 's' : ''}? Eles saem do quadro e ficam em "Ver arquivadas".`)) {
                onArchive(tasks.map(t => t.id))
              }
            }}
            title="Arquivar todos os concluídos"
            className="flex items-center gap-1 text-[9px] font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 px-1.5 py-0.5 rounded-full ring-1 ring-emerald-200 transition-colors"
          >
            <Archive size={9} /> Arquivar todos
          </button>
        )}
        <span className="text-[10px] font-semibold text-[#9ca3af] bg-[#f3f4f6] px-1.5 py-0.5 rounded-full">
          {tasks.length}
        </span>
        <button
          onClick={() => onAddTask(status)}
          className="w-5 h-5 flex items-center justify-center rounded-md text-[#c5cdd8] hover:text-[#374151] hover:bg-[#f3f4f6] transition-colors"
          title={`Nova tarefa em ${label}`}
        >
          <Plus size={12} />
        </button>
      </div>

      {/* Zona de drop */}
      <div
        ref={setNodeRef}
        className={cn(
          'flex-1 rounded-2xl p-2 space-y-2 min-h-[400px] transition-all duration-150',
          isOver
            ? cn('ring-2', pal.ring, pal.dropBg)
            : 'bg-[#f3f4f6]',
        )}
      >
        <SortableContext items={tasks.map(t => t.id)} strategy={verticalListSortingStrategy}>
          {tasks.map(task => (
            <KanbanCard
              key={task.id}
              task={task}
              userColor={userColor}
              onEdit={onEdit}
              onDelete={onDelete}
              onArchive={onArchive ? (id) => onArchive([id]) : undefined}
            />
          ))}
        </SortableContext>

        {tasks.length === 0 && (
          <div
            className={cn(
              'h-20 rounded-xl border-2 border-dashed flex items-center justify-center transition-colors',
              isOver
                ? cn('border-opacity-60', pal.dot.replace('bg-', 'border-'), 'bg-white/40')
                : pal.emptyBorder,
            )}
          >
            <span className="text-[11px] text-[#c5cdd8]">
              {isOver ? 'Solte aqui' : 'Nenhuma tarefa'}
            </span>
          </div>
        )}
      </div>
    </div>
  )
}

// ─── PersonalBoard ────────────────────────────────────────────────────────────
interface Props {
  tasks:         KanbanTask[]
  currentUser:   KanbanProfile
  onTasksChange: (tasks: KanbanTask[]) => void
  onEdit:        (task: KanbanTask) => void
  onDelete:      (id: string) => void
  onArchive?:    (ids: string[]) => void
  onAddTask:     (status: KanbanStatus) => void
  activeTask:    KanbanTask | null
  onDragStart:   (task: KanbanTask) => void
  onDragEnd:     (event: DragEndEvent) => void
}

export default function PersonalBoard({
  tasks, currentUser, onTasksChange, onEdit, onDelete, onArchive, onAddTask,
  activeTask, onDragStart, onDragEnd,
}: Props) {
  const sensors   = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }))
  const userColor = currentUser.cor_kanban ?? '#145A5B'
  // "Ordenar por" vale para as quatro colunas; é preferência de quem usa este navegador.
  const salva = useSyncExternalStore<Ordenacao>(semAssinatura, () => lerPreferencia('personal').padrao, () => 'manual')
  const [escolha, setEscolha] = useState<Ordenacao | null>(null)
  const ordenacao = escolha ?? salva
  const [avisoOrdem, setAvisoOrdem] = useState('')
  const mudarOrdenacao = (v: Ordenacao) => { setEscolha(v); setAvisoOrdem(''); gravarPreferencia('personal', { padrao: v, colunas: {} }) }
  // Nomes que esta pessoa deu às colunas (guardados no sistema: acompanham a pessoa em qualquer computador).
  const [nomesSalvos, setNomesSalvos] = useState<Partial<Record<KanbanStatus, string>>>({})
  const [avisoNome, setAvisoNome] = useState('')
  useEffect(() => {
    let vivo = true
    fetch('/api/kanban-colunas-pessoais')
      .then(r => (r.ok ? r.json() : null))
      .then(d => { if (vivo && d?.nomes) setNomesSalvos(d.nomes) })
      .catch(() => {})
    return () => { vivo = false }
  }, [])
  const nomes = nomesDasColunas(nomesSalvos)
  function renomearColuna(status: KanbanStatus, nome: string | null) {
    const antes = nomesSalvos
    setAvisoNome('')
    setNomesSalvos(prev => {
      const proximo = { ...prev }
      if (nome) proximo[status] = nome; else delete proximo[status]
      return proximo
    })
    const falhou = () => { setNomesSalvos(antes); setAvisoNome('Não foi possível salvar o nome da coluna. Tente de novo.') }
    fetch('/api/kanban-colunas-pessoais', {
      method:  'PUT',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify({ status, nome }),
    }).then(r => { if (!r.ok) falhou() }).catch(falhou)
  }
  const columns   = getPersonalColumns(tasks, currentUser.id).map(c => ({ ...c, label: nomes[c.status], tasks: ordenarCartoes(c.tasks, ordenacao) }))

  function handleDragStart({ active }: DragStartEvent) {
    const task = tasks.find(t => t.id === active.id)
    if (task) onDragStart(task)
  }

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event
    onDragEnd(event)  // propaga para o board pai registrar no banco

    if (!over || active.id === over.id) return

    const draggedTask = tasks.find(t => t.id === active.id)
    if (!draggedTask) return

    const overIdStr = String(over.id)
    const isColumn  = overIdStr.startsWith('personal::')

    // Coluna de destino: se soltou na área vazia da coluna ("personal::status"), vem do id do
    // droppable; se soltou EM CIMA de outro card, é a coluna do card sob o qual foi solto.
    const targetTask = isColumn ? null : tasks.find(t => t.id === over.id)
    const destStatus = isColumn
      ? (overIdStr.replace('personal::', '') as KanbanStatus)
      : targetTask?.status

    if (!destStatus) return

    // Ordem manual: a lista de referência são TODOS os cartões da pessoa, na ordem em que ela os deixou;
    // as 4 colunas mostram cada uma a sua parte dessa mesma ordem. Soltar numa área vazia = fim da lista.
    const meus   = tasks.filter(t => t.responsavel_id === currentUser.id).sort(compararTarefas).map(t => ({ id: t.id, ordem: t.ordem }))
    const mudouStatus = destStatus !== draggedTask.status
    // Ordenado automaticamente: arrastar troca de coluna, mas não grava posição (a ordem manual fica preservada).
    if (ordenacao !== 'manual' && !mudouStatus) { setAvisoOrdem(AVISO_COLUNA_ORDENADA); return }
    const ordens = ordenacao === 'manual' ? calcularOrdens({ cartaoId: draggedTask.id, coluna: meus, sobreId: targetTask?.id ?? null }) : []
    if (!mudouStatus && ordens.length === 0) return

    const atualizadas = aplicarOrdens(
      tasks.map(t => t.id === draggedTask.id && mudouStatus
        ? { ...t, status: destStatus, concluido_em: destStatus === 'concluido' ? new Date().toISOString() : null }
        : t),
      ordens,
    )
    onTasksChange(atualizadas)

    const ordemDoCartao = ordens.find(o => o.id === draggedTask.id)?.ordem
    const demais = ordens.filter(o => !(mudouStatus && o.id === draggedTask.id))
    const falhou = () => onTasksChange(tasks) // desfaz na tela se não gravou
    if (mudouStatus) {
      fetch(`/api/kanban-tasks/${draggedTask.id}`, {
        method:  'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({ status: destStatus, ...(ordemDoCartao !== undefined ? { ordem: ordemDoCartao } : {}) }),
      }).then(r => { if (!r.ok) falhou() }).catch(falhou)
    }
    if (demais.length > 0) void salvarOrdens(demais).then(ok => { if (!ok) falhou() })
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={sobOPonteiro}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
    >
      {/* Identidade do usuário */}
      <div className="flex items-center gap-3 mb-5">
        <div
          className="w-9 h-9 rounded-xl flex items-center justify-center text-white text-[13px] font-bold shrink-0"
          style={{ background: userColor }}
        >
          {currentUser.nome.slice(0, 2).toUpperCase()}
        </div>
        <div>
          <p className="text-[14px] font-bold text-[#0f1923]">{currentUser.nome}</p>
          <p className="text-[11px] text-[#9ca3af]">
            {tasks.filter(t => t.responsavel_id === currentUser.id).length} tarefa
            {tasks.filter(t => t.responsavel_id === currentUser.id).length !== 1 ? 's' : ''} atribuídas
          </p>
        </div>
      </div>

      <div className="flex items-center gap-1.5 mb-3 text-[12px] text-[var(--color-ink-2)]">
        Ordenar por
        <SeletorOrdenacao valor={ordenacao} onChange={mudarOrdenacao} titulo="Ordenar os cartões" className="px-2 py-1 rounded-lg border border-[var(--color-border)] bg-white" />
      </div>
      {avisoOrdem && <div role="status" className="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[12px] text-amber-800">{avisoOrdem}</div>}
      {avisoNome && <div role="status" className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[12px] text-red-700">{avisoNome}</div>}

      {/* 4 colunas horizontais */}
      <div className="flex gap-4 overflow-x-auto pb-4">
        {columns.map(col => (
          <PersonalColumn
            key={col.status}
            status={col.status}
            label={col.label}
            tasks={col.tasks}
            userColor={userColor}
            onEdit={onEdit}
            onDelete={onDelete}
            onArchive={onArchive}
            onAddTask={onAddTask}
            onRename={renomearColuna}
          />
        ))}
      </div>

      <DragOverlay>
        {activeTask && (
          <div className="rotate-1 scale-105 shadow-2xl">
            <KanbanCard
              task={activeTask}
              userColor={userColor}
              onEdit={() => {}}
              onDelete={() => {}}
            />
          </div>
        )}
      </DragOverlay>
    </DndContext>
  )
}
