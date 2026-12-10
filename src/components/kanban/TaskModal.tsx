'use client'

import { useState, useEffect, useRef, useCallback } from 'react'
import { X, Loader2, AlignLeft } from 'lucide-react'
import { cn } from '@/lib/utils'
import SearchableCombobox from '@/components/ui/SearchableCombobox'
import { fetchProcessoOptions, fetchUsuarioOptions } from '@/lib/search/remote'
import type { KanbanTask, KanbanStatus, KanbanPrioridade } from '@/types/kanban'
import type { KanbanProfile } from '@/types/kanban'
import AnexosDoCartao from './AnexosDoCartao'
import EtiquetasDoCartao from './EtiquetasDoCartao'
import ConversaDoCartao from './ConversaDoCartao'
import TextoRico from './TextoRico'
import { useConversa } from './useConversa'
import { camposDoDestino, opcoesDeDestino } from '@/lib/kanban/destino-cartao'
import type { ListaMapeada } from '@/lib/kanban.service'

const AREAS = [
  'Civil', 'Trabalhista', 'Criminal', 'Tributário',
  'Previdenciário', 'Administrativo', 'Família', 'Empresarial', 'Outro',
]

const FALTA_TITULO = 'Escreva o título do cartão para poder salvar.'

interface Processo { id: string; titulo: string; numero_processo?: string | null }

interface Props {
  task?:      KanbanTask | null     // null = criar novo
  profiles:   KanbanProfile[]
  processos:  Processo[]
  /** cartão novo: coluna já escolhida (id da pessoa, `__list__<id>` ou vazio) */
  destinoInicial?: string
  /** listas do quadro que podem receber cartão novo */
  listas?: ListaMapeada[]
  defaultStatus?: KanbanStatus
  publicacaoId?: string             // vindo de publicações
  publicacaoTexto?: string          // sugestão de título
  onClose: () => void
  onSave:  (data: Partial<KanbanTask>) => Promise<void>
  /** avisa o quadro quantos comentários e anexos o cartão tem */
  onContagem?: (taskId: string, comentarios: number, anexos: number) => void
  /** avisa o quadro quais etiquetas o cartão passou a ter */
  onEtiquetas?: (taskId: string, etiquetas: Array<{ id: string; nome: string; cor: string }>) => void
}

const inputCls = 'w-full px-3 py-2.5 text-[13px] bg-[#f9fafb] border border-[#e5e7eb] rounded-xl outline-none focus:bg-white focus:border-[#145A5B] text-[#374151] placeholder:text-[#c5cdd8] transition-all'

export default function TaskModal({
  task, profiles, processos, destinoInicial, listas = [], defaultStatus,
  publicacaoId, publicacaoTexto, onClose, onSave, onContagem, onEtiquetas,
}: Props) {
  const isEdit = !!task

  const taskId = task?.id ?? null
  const contar = useCallback((c: number, a: number) => { if (taskId) onContagem?.(taskId, c, a) }, [taskId, onContagem])
  const conversa = useConversa(taskId, contar)
  // Como no Trello: a descrição aparece formatada; o botão "Editar" abre o texto.
  const [editandoDescricao, setEditandoDescricao] = useState(!task?.descricao)
  const tituloRef = useRef<HTMLTextAreaElement>(null)

  const [titulo,        setTitulo]        = useState(task?.titulo ?? publicacaoTexto ?? '')
  const [descricao,     setDescricao]     = useState(task?.descricao ?? '')
  const [status,        setStatus]        = useState<KanbanStatus>(task?.status ?? defaultStatus ?? 'a_fazer')
  const [prioridade,    setPrioridade]    = useState<KanbanPrioridade>(task?.prioridade ?? 'media')
  const [responsavelId, setResponsavelId] = useState(task?.responsavel_id ?? '')
  const [destino,       setDestino]       = useState(destinoInicial ?? '')
  const opcoes = opcoesDeDestino(profiles, listas)
  const [processoId,    setProcessoId]    = useState(task?.processo_id ?? '')
  const [partes,        setPartes]        = useState(task?.partes_resumidas ?? '')
  const [areaJuridica,  setAreaJuridica]  = useState(task?.area_juridica ?? '')
  const [pendencia,     setPendencia]     = useState(task?.pendencia_motivo ?? '')
  const [prazo,         setPrazo]         = useState(task?.data ?? '')
  const [saving,        setSaving]        = useState(false)
  const [erro,          setErro]          = useState('')

  // O título cresce até caber inteiro (os das publicações são longos).
  useEffect(() => {
    const t = tituloRef.current
    if (!t) return
    t.style.height = 'auto'
    t.style.height = `${t.scrollHeight + t.offsetHeight - t.clientHeight}px` // soma a borda
  }, [titulo])

  // Auto-preenche número do processo ao selecionar processo
  const processoSel = processos.find(p => p.id === processoId)

  useEffect(() => {
    if (status !== 'com_pendencia') setPendencia('')
  }, [status])

  async function handleSave() {
    if (!titulo.trim()) { setErro(FALTA_TITULO); tituloRef.current?.focus(); return }
    setSaving(true)
    setErro('')
    try {
      await onSave({
        titulo:           titulo.trim(),
        descricao:        descricao.trim() || null,
        status,
        prioridade,
        // Cartão novo: o "Para quem" decide a coluna; na edição, só o responsável.
        ...(isEdit ? { responsavel_id: responsavelId || null } : camposDoDestino(destino)),
        processo_id:      processoId || null,
        numero_processo:  processoSel?.numero_processo ?? task?.numero_processo ?? null,
        partes_resumidas: partes.trim() || null,
        area_juridica:    areaJuridica || null,
        pendencia_motivo: pendencia.trim() || null,
        data:             prazo || null,
        publicacao_id:    publicacaoId ?? task?.publicacao_id ?? null,
        origem:           publicacaoId ? 'publicacao' : task?.origem ?? 'manual',
      })
      onClose()
    } catch {
      setErro('Erro ao salvar. Tente novamente.')
    } finally {
      setSaving(false)
    }
  }

  const STATUS_OPT: { v: KanbanStatus; l: string }[] = [
    { v: 'a_fazer',       l: 'A Fazer'       },
    { v: 'fazendo',       l: 'Fazendo'       },
    { v: 'com_pendencia', l: 'Com Pendência' },
    { v: 'concluido',     l: 'Concluído'     },
  ]
  const PRI_OPT: { v: KanbanPrioridade; l: string }[] = [
    { v: 'baixa',   l: 'Baixa'   },
    { v: 'media',   l: 'Média'   },
    { v: 'alta',    l: 'Alta'    },
    { v: 'urgente', l: 'Urgente' },
  ]

  const lista = task?.trello_list_nome ?? task?.responsavel?.nome ?? null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4" onClick={onClose}>
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={isEdit ? 'Cartão' : 'Novo cartão'}
        className={cn('relative flex w-full flex-col overflow-hidden rounded-2xl bg-white shadow-2xl max-h-[94vh]', isEdit ? 'max-w-5xl lg:h-[90vh]' : 'max-w-xl')}
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 border-b border-[#eef0f3] px-5 py-3">
          <span className="truncate rounded-lg bg-[#eef0f3] px-2.5 py-1 text-[12px] font-semibold uppercase tracking-wide text-[#44546f]">
            {isEdit ? lista ?? 'Cartão' : 'Novo cartão'}
          </span>
          <button onClick={onClose} aria-label="Fechar" className="w-8 h-8 shrink-0 flex items-center justify-center rounded-xl hover:bg-[#f3f4f6] text-[#9ca3af]">
            <X size={16} />
          </button>
        </div>

        <div className={cn('min-h-0 flex-1 overflow-y-auto', isEdit && 'lg:grid lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:overflow-hidden')}>
          {/* Esquerda: o cartão */}
          <div className="flex flex-col lg:min-h-0">
          <div className="px-5 py-4 space-y-4 lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
          <div>
            {!isEdit && (
              <label htmlFor="cartao-titulo" className="block text-[11px] font-semibold text-[#7a8899] uppercase tracking-wide mb-1.5">Título (obrigatório)</label>
            )}
            <textarea
              id="cartao-titulo"
              ref={tituloRef}
              value={titulo}
              rows={1}
              autoFocus={!isEdit}
              onChange={e => { setTitulo(e.target.value.replace(/\n/g, ' ')); setErro('') }}
              placeholder={isEdit ? 'Título do cartão' : 'Ex.: número do processo - cliente x parte - o que fazer'}
              aria-label={isEdit ? 'Título' : undefined}
              aria-invalid={erro === FALTA_TITULO}
              className={isEdit
                ? 'w-full resize-none overflow-hidden rounded-lg border border-transparent bg-transparent px-1 text-[19px] font-bold leading-snug text-[#172b4d] outline-none hover:border-[#e5e7eb] focus:border-[#145A5B] placeholder:text-[#c5cdd8]'
                : cn(inputCls, 'resize-none overflow-hidden text-[15px] font-semibold', erro === FALTA_TITULO && 'border-red-400 focus:border-red-500')}
            />
            {erro === FALTA_TITULO && <p role="alert" className="mt-1.5 text-[12px] text-red-600">{erro}</p>}
          </div>

          {/* Responsável + Prazo */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="cartao-para" className="block text-[11px] font-semibold text-[#7a8899] uppercase tracking-wide mb-1.5">{isEdit ? 'Responsável' : 'Para quem'}</label>
              {!isEdit ? (
                <select id="cartao-para" className={inputCls} value={destino} onChange={e => setDestino(e.target.value)}>
                  <option value="">— Sem responsável —</option>
                  <optgroup label="Pessoas">
                    {opcoes.pessoas.map(o => <option key={o.valor} value={o.valor}>{o.nome}</option>)}
                  </optgroup>
                  {opcoes.listas.length > 0 && (
                    <optgroup label="Listas do quadro">
                      {opcoes.listas.map(o => <option key={o.valor} value={o.valor}>{o.nome}</option>)}
                    </optgroup>
                  )}
                </select>
              ) : (
              <SearchableCombobox
                value={responsavelId}
                selectedOption={profiles.find(p => p.id === responsavelId) ? {
                  value: responsavelId,
                  label: profiles.find(p => p.id === responsavelId)?.nome ?? '',
                  description: profiles.find(p => p.id === responsavelId)?.role ?? null,
                } : null}
                onChange={(value) => setResponsavelId(value)}
                loadOptions={async (query) => fetchUsuarioOptions(query, 10)}
                placeholder="— Sem responsável —"
                searchPlaceholder="Buscar responsável por nome, e-mail ou função"
                helperText="Digite ao menos 2 caracteres."
                emptyText="Digite para buscar responsáveis."
                noResultsText="Nenhum resultado encontrado."
                allowClear
              />
              )}
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#7a8899] uppercase tracking-wide mb-1.5">Prazo</label>
              <input type="date" value={prazo} onChange={e => setPrazo(e.target.value)} className={inputCls} />
            </div>
          </div>

          {/* Status + Prioridade */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-[#7a8899] uppercase tracking-wide mb-1.5">Status</label>
              <select className={inputCls} value={status} onChange={e => setStatus(e.target.value as KanbanStatus)}>
                {STATUS_OPT.map(o => <option key={o.v} value={o.v}>{o.l}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#7a8899] uppercase tracking-wide mb-1.5">Prioridade</label>
              <select className={inputCls} value={prioridade} onChange={e => setPrioridade(e.target.value as KanbanPrioridade)}>
                {PRI_OPT.map(o => <option key={o.v} value={o.v}>{o.l}</option>)}
              </select>
            </div>
          </div>

          {/* Motivo de pendência (apenas se status = com_pendencia) */}
          {status === 'com_pendencia' && (
            <div>
              <label className="block text-[11px] font-semibold text-orange-600 uppercase tracking-wide mb-1.5">Motivo da pendência</label>
              <input
                value={pendencia}
                onChange={e => setPendencia(e.target.value)}
                placeholder="Ex: Aguardando documentos do cliente"
                className={cn(inputCls, 'focus:border-orange-400')}
              />
            </div>
          )}

          {/* Descrição */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <h3 className="flex items-center gap-2 text-[13px] font-bold text-[#172b4d]"><AlignLeft size={15} /> Descrição</h3>
              {!editandoDescricao && (
                <button type="button" onClick={() => setEditandoDescricao(true)} className="text-[12px] font-medium text-[#44546f] border border-[#d5d9e0] rounded-lg px-2.5 py-1.5 hover:bg-[#f9fafb]">
                  Editar
                </button>
              )}
            </div>
            {editandoDescricao ? (
              <textarea
                value={descricao}
                onChange={e => setDescricao(e.target.value)}
                rows={isEdit ? 12 : 4}
                placeholder="Detalhes adicionais…"
                aria-label="Descrição"
                className={cn(inputCls, 'resize-y leading-relaxed')}
              />
            ) : (
              <TextoRico texto={descricao} className="text-[13px] leading-relaxed text-[#172b4d]" />
            )}
          </div>

          {isEdit && task && (
            <EtiquetasDoCartao
              taskId={task.id}
              atuais={(task.kanban_cartao_etiquetas ?? []).flatMap(x => (x.etiqueta ? [x.etiqueta] : []))}
              onChange={etiquetas => onEtiquetas?.(task.id, etiquetas)}
            />
          )}

          {isEdit && task && (
            <AnexosDoCartao
              taskId={task.id}
              anexos={conversa.anexos}
              eu={conversa.eu}
              enviando={conversa.enviando}
              aviso={conversa.avisoAnexo}
              onEnviar={conversa.enviarArquivos}
              onApagar={conversa.apagarAnexo}
            />
          )}

          {/* Processo */}
          <div>
            <label className="block text-[11px] font-semibold text-[#7a8899] uppercase tracking-wide mb-1.5">Processo vinculado</label>
            <SearchableCombobox
              value={processoId}
              selectedOption={processos.find(p => p.id === processoId) ? {
                value: processoId,
                label: processos.find(p => p.id === processoId)?.titulo ?? '',
                description: processos.find(p => p.id === processoId)?.numero_processo ?? null,
              } : null}
              onChange={(value) => setProcessoId(value)}
              loadOptions={async (query) => fetchProcessoOptions(query, 10)}
              placeholder="— Nenhum —"
              searchPlaceholder="Buscar processo por número, cliente ou parte contrária"
              helperText="Digite ao menos 2 caracteres."
              emptyText="Digite para buscar processos."
              noResultsText="Nenhum resultado encontrado."
              allowClear
            />
          </div>

          {/* Partes / Área */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-[#7a8899] uppercase tracking-wide mb-1.5">Partes resumidas</label>
              <input value={partes} onChange={e => setPartes(e.target.value)} placeholder="Ex: Silva x Banco" className={inputCls} />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#7a8899] uppercase tracking-wide mb-1.5">Área jurídica</label>
              <select className={inputCls} value={areaJuridica} onChange={e => setAreaJuridica(e.target.value)}>
                <option value="">— Nenhuma —</option>
                {AREAS.map(a => <option key={a} value={a}>{a}</option>)}
              </select>
            </div>
          </div>

          {publicacaoId && (
            <div className="flex items-center gap-2 bg-violet-50 rounded-xl px-3 py-2.5 border border-violet-100">
              <span className="text-[11px] text-violet-700 font-medium">
                Esta tarefa será vinculada a uma publicação.
              </span>
            </div>
          )}

          {erro && erro !== FALTA_TITULO && <p className="text-[12px] text-red-600 bg-red-50 px-3 py-2 rounded-lg">{erro}</p>}

          </div>

          {/* Ações: sempre à vista no pé da coluna */}
          <div className="sticky bottom-0 flex shrink-0 gap-2 border-t border-[#eef0f3] bg-white px-5 py-3">
            <button onClick={onClose} className="flex-1 py-2.5 rounded-xl border border-[#D0DCDC] text-[13px] text-[#7a8899] hover:bg-[#f9fafb]">
              Cancelar
            </button>
            <button
              onClick={handleSave}
              disabled={saving}
              className="flex-1 py-2.5 rounded-xl bg-[#0F3D3E] text-white text-[13px] font-semibold hover:bg-[#145A5B] disabled:opacity-40 flex items-center justify-center gap-2"
            >
              {saving && <Loader2 size={13} className="animate-spin" />}
              {saving ? 'Salvando…' : isEdit ? 'Salvar alterações' : 'Criar cartão'}
            </button>
          </div>
          </div>

          {/* Direita: comentários e atividade */}
          {isEdit && (
            <div className="border-t border-[#eef0f3] bg-[#f7f8fa] px-5 py-4 lg:min-h-0 lg:overflow-y-auto lg:border-l lg:border-t-0">
              <ConversaDoCartao
                comentarios={conversa.comentarios}
                atividade={conversa.atividade}
                eu={conversa.eu}
                carregando={conversa.carregando}
                aviso={conversa.avisoComentario}
                onComentar={conversa.comentar}
                onApagar={conversa.apagarComentario}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
