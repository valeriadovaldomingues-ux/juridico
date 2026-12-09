'use client'

import { useEffect, useRef, useState } from 'react'
import { X, Copy, Trash2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import SearchableCombobox, { type SearchableComboboxOption } from '@/components/ui/SearchableCombobox'
import { createClient } from '@/lib/supabase/client'
import { fetchClienteOptions, fetchProcessoOptions, fetchUsuarioOptions } from '@/lib/search/remote'
import {
  AgendaForm, AgendaItem, Processo, Cliente,
  TIPO_CFG, PRIO_CFG, TIPO_OPCOES, TIPO_TEM_PRAZO, Status, Prioridade,
} from './agenda-types'
import type { AgendaTimeEntry, UserRole } from '@/types'
import AgendaTimeEntriesSection from './components/AgendaTimeEntriesSection'
import type { AgendaTimeEntryDraft } from '@/lib/agenda-time-entries'
import { exigeHoras, faltaLancarHoras, lerMinutos } from '@/lib/agenda/horas-obrigatorias'
import { AUDIENCIA_MODALIDADES, AUDIENCIA_TIPOS, avisoTipoDivergente, carregarEquipe, ehAudienciaOuPericia, erroProcessoDaAudiencia, opcoesDeResponsavel, responsaveisDaAudiencia, trocarResponsavel } from '@/lib/agenda/audiencia'

interface Props {
  form: AgendaForm
  setForm: (f: AgendaForm) => void
  isEdit: boolean
  agendaItem: AgendaItem | null
  onSave: () => void
  onDelete?: () => void
  onDuplicate?: () => void
  canDelete: boolean
  currentUserId: string
  currentUserRole: UserRole
  canManageTimeEntries: boolean
  timeEntries: AgendaTimeEntry[]
  onUpsertTimeEntry: (entryId: string | null, draft: AgendaTimeEntryDraft) => Promise<AgendaTimeEntry | null>
  onDeleteTimeEntry: (entryId: string) => Promise<boolean>
  timeEntrySaving: boolean
  timeEntryDeletingId: string | null
  onClose: () => void
  saving: boolean
}

export default function AgendaModal({
  form, setForm, isEdit, agendaItem,
  onSave, onDelete, onDuplicate, canDelete,
  currentUserId, currentUserRole, canManageTimeEntries, timeEntries,
  onUpsertTimeEntry, onDeleteTimeEntry, timeEntrySaving, timeEntryDeletingId,
  onClose, saving,
}: Props) {
  const ref = useRef<HTMLInputElement>(null)

  // O combobox só sabe o id escolhido; sem a opção selecionada ele volta a mostrar "— Nenhum —".
  // Guarda a opção ao escolher e, ao abrir um item que já tem cliente/processo, busca o nome.
  const [clienteSel, setClienteSel] = useState<SearchableComboboxOption | null>(null)
  const [processoSel, setProcessoSel] = useState<SearchableComboboxOption | null>(null)

  useEffect(() => {
    if (!form.cliente_id || clienteSel?.value === form.cliente_id) return
    let cancelado = false
    createClient().from('clientes').select('id, nome').eq('id', form.cliente_id).maybeSingle().then(({ data }) => {
      if (!cancelado && data) setClienteSel({ value: data.id, label: data.nome, description: null })
    })
    return () => { cancelado = true }
  }, [form.cliente_id, clienteSel?.value])

  useEffect(() => {
    if (!form.processo_id || processoSel?.value === form.processo_id) return
    let cancelado = false
    createClient().from('processos').select('id, titulo, numero_processo').eq('id', form.processo_id).maybeSingle().then(({ data }) => {
      if (!cancelado && data) setProcessoSel({ value: data.id, label: data.titulo, description: data.numero_processo ?? null })
    })
    return () => { cancelado = true }
  }, [form.processo_id, processoSel?.value])

  useEffect(() => {
    ref.current?.focus()
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [onClose])

  const set = (patch: Partial<AgendaForm>) => setForm({ ...form, ...patch })

  const hasPrazo = TIPO_TEM_PRAZO.has(form.tipo)
  const ehAudiencia = ehAudienciaOuPericia(form.tipo)
  const erroProcesso = erroProcessoDaAudiencia(form.tipo, form.processo_id)
  const avisoTipo = avisoTipoDivergente(form.tipo, form.titulo, form.descricao)
  const responsaveis = responsaveisDaAudiencia(form.responsavel)
  const pedeTempo = !isEdit && exigeHoras(form.tipo)
  const tempoOk = !pedeTempo || lerMinutos(form.tempo) !== null
  const horasEmFalta = isEdit && !!agendaItem && faltaLancarHoras({ tipo: form.tipo, status: form.status, time_entries: timeEntries })

  const [equipe, setEquipe] = useState<string[]>([])
  useEffect(() => {
    let vivo = true
    carregarEquipe(createClient()).then(nomes => { if (vivo) setEquipe(nomes) }).catch(() => {})
    return () => { vivo = false }
  }, [])

  const inputCls = [
    'w-full rounded-xl border border-[var(--color-border)] bg-white',
    'px-3.5 py-2.5 text-[13px] text-[var(--color-ink)] placeholder:text-[var(--color-ink-3)]',
    'focus:outline-none focus:border-[var(--color-copper)] focus:ring-2 focus:ring-[var(--color-copper)]/10 transition-colors',
  ].join(' ')
  const labelCls = 'block text-[11px] font-semibold text-[var(--color-ink-2)] mb-1.5 uppercase tracking-[0.08em]'

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" onClick={onClose}>
      <div className="absolute inset-0 bg-black/30 backdrop-blur-sm" />
      <div
        className="relative bg-[var(--color-surface)] rounded-2xl border border-[var(--color-border)] shadow-2xl w-full max-w-3xl max-h-[90vh] overflow-y-auto"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 pt-6 pb-4 border-b border-[var(--color-border)] bg-[var(--color-surface-warm)]/55">
          <h2 className="font-brand text-[24px] font-semibold text-[var(--color-ink)]">
            {isEdit ? 'Editar item' : 'Novo item'}
          </h2>
          <div className="flex items-center gap-1">
            {isEdit && onDuplicate && (
              <button
                onClick={onDuplicate}
                title="Duplicar item"
                className="w-8 h-8 flex items-center justify-center rounded-xl hover:bg-[#F0F6F6] transition-colors"
              >
                <Copy size={14} className="text-[#9aabb8]" />
              </button>
            )}
            <button onClick={onClose} className="w-8 h-8 flex items-center justify-center rounded-xl hover:bg-[#F0F6F6] transition-colors">
              <X size={15} className="text-[#9aabb8]" />
            </button>
          </div>
        </div>

        <div className="px-6 py-5 space-y-4">
          {/* Cliente + Parte Contrária */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Cliente</label>
              <SearchableCombobox
                value={form.cliente_id}
                selectedOption={clienteSel?.value === form.cliente_id ? clienteSel : null}
                onChange={(value, option) => { setClienteSel(option); set({ cliente_id: value }) }}
                loadOptions={async (query) => fetchClienteOptions(query, 10)}
                placeholder="— Nenhum —"
                searchPlaceholder="Buscar cliente por nome, CPF/CNPJ, telefone ou e-mail"
                helperText="Digite ao menos 2 caracteres."
                emptyText="Digite para buscar clientes."
                noResultsText="Nenhum resultado encontrado."
                allowClear
              />
            </div>
            <div>
              <label className={labelCls}>Parte Contrária</label>
              <input
                className={inputCls}
                placeholder="Nome da parte contrária"
                value={form.parte_contraria}
                onChange={e => set({ parte_contraria: e.target.value })}
              />
            </div>
          </div>

          {/* Título */}
          <div>
            <label className={labelCls}>Título *</label>
            <input
              ref={ref}
              className={inputCls}
              placeholder="Descrição do compromisso"
              value={form.titulo}
              onChange={e => set({ titulo: e.target.value })}
            />
          </div>

          {/* Tipo */}
          <div>
            <label className={labelCls}>Tipo</label>
            <select
              className={inputCls}
              value={form.tipo}
              onChange={e => set({ tipo: e.target.value as AgendaForm['tipo'] })}
            >
              {TIPO_OPCOES.map(k => (
                <option key={k} value={k}>{TIPO_CFG[k].label}</option>
              ))}
            </select>
            {avisoTipo && (
              <div role="status" className="mt-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-[12px] text-amber-900">
                {avisoTipo}{' '}
                <button type="button" className="font-semibold underline" onClick={() => set({ tipo: 'audiencia' })}>
                  Mudar para Audiência
                </button>
              </div>
            )}
          </div>

          {/* Prioridade */}
          <div>
            <label className={labelCls}>Prioridade</label>
            <div className="flex gap-2">
              {(Object.entries(PRIO_CFG) as [Prioridade, typeof PRIO_CFG[Prioridade]][]).map(([k, v]) => (
                <button
                  key={k}
                  onClick={() => set({ prioridade: k })}
                  className={cn(
                    'flex-1 py-2 rounded-xl border-2 text-[12px] font-semibold transition-all',
                    form.prioridade === k
                      ? `${v.bg} ${v.text} border-current`
                      : 'border-[var(--color-border)] text-[var(--color-ink-3)] hover:border-[var(--color-copper)]/50'
                  )}
                >
                  {v.label}
                </button>
              ))}
            </div>
          </div>

          {/* Data início + hora */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Data início *</label>
              <input type="date" className={inputCls} value={form.data_inicio} onChange={e => set({ data_inicio: e.target.value })} />
            </div>
            <div>
              <label className={labelCls}>Hora início (opcional)</label>
              <input type="time" className={inputCls} value={form.hora_inicio} onChange={e => set({ hora_inicio: e.target.value })} />
            </div>
          </div>

          {/* Data fim + hora fim */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Data fim</label>
              <input type="date" className={inputCls} value={form.data_fim} onChange={e => set({ data_fim: e.target.value })} />
            </div>
            <div>
              <label className={labelCls}>Hora fim</label>
              <input type="time" className={inputCls} value={form.hora_fim} onChange={e => set({ hora_fim: e.target.value })} />
            </div>
          </div>

          {/* Prazo fatal (prazos e audiências) */}
          {hasPrazo && (
            <div>
              <label className={labelCls}>Prazo fatal</label>
              <input type="date" className={inputCls} value={form.prazo_final} onChange={e => set({ prazo_final: e.target.value })} />
            </div>
          )}

          {/* Status */}
          <div>
            <label className={labelCls}>Status</label>
            <select className={inputCls} value={form.status} onChange={e => set({ status: e.target.value as Status })}>
              <option value="pendente">{ehAudiencia ? 'Aberta' : 'Pendente'}</option>
              <option value="concluido">{ehAudiencia ? 'Realizada' : 'Concluído'}</option>
              <option value="cancelado">{ehAudiencia ? 'Cancelada' : 'Cancelado'}</option>
            </select>
          </div>

          {/* Campos próprios da audiência/perícia */}
          {ehAudiencia && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={labelCls}>Tipo da audiência</label>
                <select className={inputCls} value={form.audiencia_tipo} onChange={e => set({ audiencia_tipo: e.target.value })}>
                  <option value="">— Não informado —</option>
                  {Object.entries(AUDIENCIA_TIPOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </div>
              <div>
                <label className={labelCls}>Modalidade</label>
                <select className={inputCls} value={form.audiencia_modalidade} onChange={e => set({ audiencia_modalidade: e.target.value })}>
                  <option value="">— Não informada —</option>
                  {Object.entries(AUDIENCIA_MODALIDADES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </div>
              <div className="col-span-2">
                <label className={labelCls}>Link ou endereço</label>
                <input className={inputCls} placeholder="Link da sala virtual (com ID) ou endereço da audiência" value={form.audiencia_local} onChange={e => set({ audiencia_local: e.target.value })} />
              </div>
            </div>
          )}

          {/* Processo */}
          <div>
            <label className={labelCls}>Processo{ehAudiencia ? ' *' : ''}</label>
            <SearchableCombobox
              value={form.processo_id}
              selectedOption={processoSel?.value === form.processo_id ? processoSel : null}
              onChange={(value, option) => { setProcessoSel(option); set({ processo_id: value }) }}
              loadOptions={async (query) => fetchProcessoOptions(query, 10)}
              placeholder="— Nenhum —"
              searchPlaceholder="Buscar processo por número, cliente ou parte contrária"
              helperText="Digite ao menos 2 caracteres."
              emptyText="Digite para buscar processos."
              noResultsText="Nenhum resultado encontrado."
              allowClear
            />
            {erroProcesso && <p className="mt-1.5 text-[12px] text-red-600">{erroProcesso}</p>}
          </div>

          {/* Responsável (audiência: responsável e quem acompanha, guardados juntos como "Nome 1 / Nome 2") */}
          {ehAudiencia ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {([0, 1] as const).map(i => (
                <div key={i}>
                  <label className={labelCls} htmlFor={`responsavel-${i}`}>{i === 0 ? 'Responsável' : 'Quem vai acompanhar'}</label>
                  <select
                    id={`responsavel-${i}`}
                    className={inputCls}
                    value={responsaveis[i] ?? ''}
                    disabled={i === 1 && !responsaveis[0]}
                    onChange={e => set({ responsavel: trocarResponsavel(form.responsavel, i, e.target.value) })}
                  >
                    <option value="">{i === 0 ? '— Escolher —' : responsaveis[0] ? '— O próprio responsável —' : '— Escolha antes o responsável —'}</option>
                    {opcoesDeResponsavel(equipe, responsaveis[i] ?? '').map(n => <option key={n} value={n}>{n}</option>)}
                  </select>
                </div>
              ))}
            </div>
          ) : (
            <div>
              <label className={labelCls}>Responsável</label>
              <ResponsavelCombobox value={form.responsavel} placeholder="Nome do responsável" onChange={nome => set({ responsavel: nome })} />
            </div>
          )}

          {/* Descrição */}
          <div>
            <label className={labelCls}>Descrição / Observações</label>
            <textarea
              rows={3}
              className={cn(inputCls, 'resize-none')}
              placeholder="Detalhes adicionais..."
              value={form.descricao}
              onChange={e => set({ descricao: e.target.value })}
            />
          </div>
        </div>

        {pedeTempo && (
          <div className="px-6 pb-4">
            <label className={cn(labelCls, !tempoOk && 'text-red-600')}>Tempo gasto *</label>
            <input
              className={cn(inputCls, !tempoOk && 'border-red-500 bg-red-50 focus:border-red-500 focus:ring-red-500/20')}
              placeholder="Ex.: 45, 1h30, 2h"
              value={form.tempo}
              onChange={e => set({ tempo: e.target.value })}
              aria-invalid={!tempoOk}
              aria-describedby="tempo-ajuda"
            />
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              {[15, 30, 45, 60, 90, 120].map(min => (
                <button key={min} type="button" onClick={() => set({ tempo: String(min) })}
                  className="rounded-full border border-[var(--color-border)] px-2.5 py-0.5 text-[11px] text-[var(--color-ink-2)] hover:bg-[var(--color-surface-warm)]">
                  {min < 60 ? `${min} min` : `${min / 60}h${min % 60 ? '30' : ''}`}
                </button>
              ))}
            </div>
            <p id="tempo-ajuda" className={cn('mt-1.5 text-[11px]', tempoOk ? 'text-[var(--color-ink-3)]' : 'font-semibold text-red-600')}>
              {tempoOk ? 'O tempo vai para as horas do cliente e para o relatório.' : 'Preencha o tempo gasto: sem ele este item não pode ser criado.'}
            </p>
          </div>
        )}

        {horasEmFalta && (
          <div className="px-6 pb-4">
            <div role="alert" className="rounded-xl border border-red-300 bg-red-50 px-3.5 py-2.5 text-[12px] font-semibold text-red-700">
              Falta lançar o tempo gasto neste item. Use “Horas” abaixo para registrar.
            </div>
          </div>
        )}

        <div className="px-6 pb-4">
          <AgendaTimeEntriesSection
            agendaItem={agendaItem}
            timeEntries={timeEntries}
            currentUserId={currentUserId}
            currentUserRole={currentUserRole}
            canManage={canManageTimeEntries}
            onUpsert={onUpsertTimeEntry}
            onDelete={onDeleteTimeEntry}
            saving={timeEntrySaving}
            deletingId={timeEntryDeletingId}
          />
        </div>

        {/* Footer */}
        <div className="px-6 pb-6 flex items-center gap-3">
          {isEdit && canDelete && onDelete && (
            <button
              onClick={onDelete}
              className="inline-flex items-center gap-1.5 text-[12px] font-medium text-red-500 hover:text-red-700 transition-colors mr-auto"
            >
              <Trash2 size={13} /> Excluir
            </button>
          )}
          <button
            onClick={onClose}
            className="flex-1 py-2.5 rounded-xl border border-[var(--color-border)] text-[13px] font-medium text-[var(--color-ink-2)] hover:bg-[var(--color-surface-warm)] transition-colors"
          >
            Cancelar
          </button>
          <button
            onClick={onSave}
            disabled={!form.titulo.trim() || !form.data_inicio || !!erroProcesso || !tempoOk || saving}
            className="flex-1 py-2.5 rounded-xl bg-[var(--color-sidebar)] hover:bg-[var(--color-petrol)] text-white text-[13px] font-semibold transition-colors disabled:opacity-40 disabled:cursor-not-allowed shadow-sm"
          >
            {saving ? 'Salvando…' : isEdit ? 'Salvar' : 'Criar'}
          </button>
        </div>
      </div>
    </div>
  )
}

/** Caixa de busca de usuário para o campo Responsável da agenda (guarda o nome). */
function ResponsavelCombobox({ value, onChange, placeholder }: { value: string; onChange: (nome: string) => void; placeholder: string }) {
  return (
    <SearchableCombobox
      value={value}
      selectedOption={value ? { value, label: value, description: null } : null}
      onChange={(_, option) => onChange(option?.label ?? '')}
      loadOptions={async (query) => (await fetchUsuarioOptions(query, 10)).map(option => ({
        value: option.label,
        label: option.label,
        description: option.description,
      }))}
      placeholder={placeholder}
      searchPlaceholder="Buscar por nome, e-mail ou função"
      helperText="Digite ao menos 2 caracteres."
      emptyText="Digite para buscar responsáveis."
      noResultsText="Nenhum resultado encontrado."
      allowClear
    />
  )
}
