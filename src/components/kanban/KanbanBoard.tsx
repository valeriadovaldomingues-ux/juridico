'use client'

import { useEffect, useState, useCallback, useRef, useMemo } from 'react'
import {
  DndContext, DragEndEvent, DragOverlay, DragStartEvent,
  PointerSensor, useSensor, useSensors, pointerWithin, type CollisionDetection,
} from '@dnd-kit/core'
import { aoSoltar, colunaConcluidos, colunaNaTela, listaDeConcluidos, separarConcluidos } from '@/lib/kanban/concluidos'
import { EyeOff, Plus, RefreshCw, Search, X } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { podeAtualizarDoTrello } from '@/lib/auth/acesso-por-usuario'
import {
  getKanbanTasks,
  createTask,
  updateTask,
  deleteTask,
  getOfficeColumns,
  getListColumns,
  getUnassignedTasks,
  resolverDestinoOffice,
  ordenarColunasTrello,
  filtrarTarefasPorBusca,
  compararTarefas,
  salvarOrdens,
  type OfficeColumn,
  type ListaMapeada,
} from '@/lib/kanban.service'
import { aplicarOrdens, calcularOrdens, chaveColuna } from '@/lib/kanban/mover'
import { entraNoQuadroEscritorio } from '@/lib/kanban/quadro'
import { colunaDoDestino, listasParaNovoCartao } from '@/lib/kanban/destino-cartao'
import PersonalBoard from './PersonalBoard'
import QuadroColuna from './QuadroColuna'
import KanbanCard from './KanbanCard'
import SeletorOrdenacao from './SeletorOrdenacao'
import { AVISO_COLUNA_ORDENADA, PREFERENCIA_VAZIA, gravarPreferencia, lerPreferencia, ordenacaoDaColuna, type Ordenacao, type PreferenciaOrdenacao } from '@/lib/kanban/ordenacao'
import PesquisaProcessos from './PesquisaProcessos'
import TaskModal from './TaskModal'
import type { KanbanTask, KanbanStatus, KanbanProfile } from '@/types/kanban'
import { getUserColor } from '@/types/kanban'

// Cor padrão quando o usuário não tem cor configurada
const DEFAULT_USER_COLOR = '#145A5B'

// Preferência de exibição do quadro do escritório — pessoal, por navegador
// (não sincroniza entre dispositivos nem aparece pra outros usuários).
const LS_HIDE_EMPTY_KEY = 'pedv:kanban:ocultar-vazios'
const LS_RECOLHIDAS_KEY = 'pedv:kanban:colunas-recolhidas'

function lerOcultarVazios(): boolean {
  try {
    return localStorage.getItem(LS_HIDE_EMPTY_KEY) === 'true'
  } catch {
    return false
  }
}

function lerRecolhidas(): string[] {
  try {
    const bruto = JSON.parse(localStorage.getItem(LS_RECOLHIDAS_KEY) ?? '[]')
    return Array.isArray(bruto) ? bruto.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}

interface Processo { id: string; titulo: string; numero_processo?: string | null }

// Quadro do escritório: vale o que está EXATAMENTE sob o ponteiro (o cartão, ou senão a coluna). O critério por
// "cantos mais próximos" jogava o cartão na coluna vizinha quando a de destino era curta ou estava vazia.
const sobOPonteiro: CollisionDetection = args => {
  const alvos = pointerWithin(args)
  const cartoes = alvos.filter(a => !String(a.id).includes('::'))
  return cartoes.length ? cartoes : alvos
}

// Quais cartões cada quadro mostra: ver entraNoQuadroEscritorio.
function doQuadro(view: 'personal' | 'office', tasks: KanbanTask[]): KanbanTask[] {
  return view === 'office' ? tasks.filter(entraNoQuadroEscritorio) : tasks
}

export default function KanbanBoard({ view }: { view: 'personal' | 'office' }) {
  // ── Estado dos dados ────────────────────────────────────────────────────────
  const [tasks,       setTasks]       = useState<KanbanTask[]>([])
  const [currentUser, setCurrentUser] = useState<KanbanProfile | null>(null)
  const [profiles,    setProfiles]    = useState<KanbanProfile[]>([])
  const [processos,   setProcessos]   = useState<Processo[]>([])
  const [officeCols,  setOfficeCols]  = useState<OfficeColumn[]>([])
  const [listasMapeadas, setListasMapeadas] = useState<ListaMapeada[]>([])
  const [loading,     setLoading]     = useState(true)
  const [erro,        setErro]        = useState('')

  // ── Estado do modal ─────────────────────────────────────────────────────────
  // undefined = fechado | null = novo | KanbanTask = edição
  const [modalTask,          setModalTask]          = useState<KanbanTask | null | undefined>(undefined)
  const [modalDefaultStatus, setModalDefaultStatus] = useState<KanbanStatus>('a_fazer')
  const [modalDestino,       setModalDestino]       = useState('')
  const [avisoCriado,        setAvisoCriado]        = useState('')

  // ── Estado do DnD ───────────────────────────────────────────────────────────
  const [activeTask, setActiveTask] = useState<KanbanTask | null>(null)
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }))

  // ── Preferências de exibição (quadro do escritório) — por navegador ────────
  const [ocultarVazios, setOcultarVazios] = useState(false)
  // Busca de cartões (nº do processo, título, parte, responsável...) — só filtra a exibição, não mexe nos dados.
  const [busca, setBusca] = useState('')
  const buscando = busca.trim().length > 0
  const tarefasVisiveis = useMemo(() => filtrarTarefasPorBusca(tasks, busca), [tasks, busca])

  // Colunas recolhidas (só o nome na vertical) — também pessoal, por navegador.
  const [recolhidas, setRecolhidas] = useState<string[]>([])

  useEffect(() => {
    setOcultarVazios(lerOcultarVazios())
    setRecolhidas(lerRecolhidas())
  }, [])

  const salvarRecolhidas = useCallback((proximas: string[]) => {
    setRecolhidas(proximas)
    try { localStorage.setItem(LS_RECOLHIDAS_KEY, JSON.stringify(proximas)) } catch { /* preferência não persiste */ }
  }, [])

  const alternarRecolhida = useCallback((id: string) => {
    salvarRecolhidas(recolhidas.includes(id) ? recolhidas.filter(x => x !== id) : [...recolhidas, id])
  }, [recolhidas, salvarRecolhidas])

  // "Ordenar por" (como no Trello): escolha de quem está olhando, guardada no navegador.
  const [ordenacao, setOrdenacao] = useState<PreferenciaOrdenacao>(PREFERENCIA_VAZIA)
  const [avisoOrdem, setAvisoOrdem] = useState('')
  useEffect(() => { setOrdenacao(lerPreferencia('office')) }, [])
  const salvarOrdenacao = useCallback((p: PreferenciaOrdenacao) => {
    setOrdenacao(p); setAvisoOrdem(''); gravarPreferencia('office', p)
  }, [])
  const ordenarColuna = useCallback((id: string, v: Ordenacao) => {
    salvarOrdenacao({ ...ordenacao, colunas: { ...ordenacao.colunas, [id]: v } })
  }, [ordenacao, salvarOrdenacao])

  const alternarOcultarVazios = useCallback(() => {
    setOcultarVazios(prev => {
      const next = !prev
      try { localStorage.setItem(LS_HIDE_EMPTY_KEY, String(next)) } catch { /* preferência não persiste */ }
      return next
    })
  }, [])

  // ── Mapa de cores dos perfis (índice garante cor elegante quando null) ──────
  const colorMap: Record<string, string> = {}
  profiles.forEach((p, i) => { colorMap[p.id] = getUserColor(p, i) })

  // ── Carregamento ────────────────────────────────────────────────────────────
  // Cada chamada invalida as anteriores (cargaRef). A recarga silenciosa (depois de sincronizar com o Trello)
  // não troca o quadro por "Carregando…" e é descartada se alguém estiver editando ou arrastando um cartão.
  const cargaRef = useRef(0)
  const emEdicaoRef = useRef(false)
  emEdicaoRef.current = modalTask !== undefined || activeTask !== null

  const carregar = useCallback(async (silencioso: boolean) => {
    const minha = ++cargaRef.current
    const cancelled = () => minha !== cargaRef.current

    async function load() {
      if (!silencioso) {
        setLoading(true)
        setErro('')
      }
      try {
        const supabase = createClient()
        const { data: { user } } = await supabase.auth.getUser()
        if (!user) { if (!cancelled() && !silencioso) setErro('Usuário não autenticado.'); return }

        const [tasksData, profilesResult, processosResult] = await Promise.all([
          getKanbanTasks(),
          // Função perfis_equipe (só id/nome/cor/cargo): a tabela profiles só deixa
          // advogados e estagiários verem o próprio perfil, o que escondia o resto da equipe.
          supabase.rpc('perfis_equipe'),
          supabase
            .from('processos')
            .select('id, titulo, numero_processo')
            .eq('status', 'ativo')
            .order('titulo'),
        ])

        if (cancelled() || (silencioso && emEdicaoRef.current)) return

        const allProfiles = ((profilesResult.data ?? []) as KanbanProfile[])
          .slice().sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
        const allProcessos = (processosResult.data ?? []) as Processo[]

        setTasks(doQuadro(view, tasksData as KanbanTask[]))
        setProfiles(allProfiles)
        setProcessos(allProcessos)

        // Perfil do usuário logado — com fallback seguro para cor_kanban
        const userProfile = allProfiles.find(p => p.id === user.id) ?? {
          id:         user.id,
          nome:       user.email?.split('@')[0] ?? 'Usuário',
          cor_kanban: DEFAULT_USER_COLOR,
          role:       'estagiario',
        }
        setCurrentUser({
          ...userProfile,
          cor_kanban: userProfile.cor_kanban ?? DEFAULT_USER_COLOR,
        })

        if (view === 'office') {
          setOfficeCols(getOfficeColumns(doQuadro(view, tasksData as KanbanTask[]), allProfiles))
          // Listas do Trello mapeadas (para mostrar também as vazias, na ordem do Trello)
          const { data: mapeadas } = await supabase
            .from('trello_list_mappings')
            .select('trello_list_id, trello_list_name, profile_id, kanban_status, posicao')
          if (!cancelled()) {
            setListasMapeadas((mapeadas ?? []).map((m: { trello_list_id: string; trello_list_name: string | null; profile_id: string | null; kanban_status: string; posicao: number | null }) => ({
              id: m.trello_list_id, nome: m.trello_list_name ?? '', pos: m.posicao, profileId: m.profile_id, status: m.kanban_status,
            })).filter(m => m.nome))
          }
        }
      } catch (err) {
        console.error('[KanbanBoard] erro ao carregar:', err)
        if (!cancelled() && !silencioso) setErro('Erro ao carregar o Kanban. Tente recarregar a página.')
      } finally {
        // Também na recarga silenciosa: ela pode ter invalidado a carga inicial ainda em andamento
        if (!cancelled()) setLoading(false)
      }
    }

    await load()
  }, [view])

  useEffect(() => {
    carregar(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- o contador não aponta para um nó do DOM; queremos o valor atual
    return () => { cargaRef.current++ }
  }, [carregar])

  // ── Sincronização com o Trello ──────────────────────────────────────────────
  // O agendamento do GitHub dispara só 2–3 vezes por dia; por isso o quadro pede a atualização ao abrir,
  // ao voltar para a aba e no botão. O servidor limita a frequência, então chamar à toa é barato.
  const [sincronizando, setSincronizando] = useState(false)
  const [atualizadoEm,  setAtualizadoEm]  = useState<Date | null>(null)
  const [avisoSync,     setAvisoSync]     = useState('')
  const sincronizandoRef = useRef(false)
  const ultimaTentativaRef = useRef(0)

  const sincronizar = useCallback(async (manual: boolean) => {
    if (sincronizandoRef.current) return
    sincronizandoRef.current = true
    ultimaTentativaRef.current = Date.now()
    setSincronizando(true)
    setAvisoSync('')
    try {
      const res = await fetch('/api/kanban/sincronizar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ manual }),
      })
      if (!res.ok) throw new Error(String(res.status))
      await carregar(true)
      setAtualizadoEm(new Date())
    } catch {
      setAvisoSync('Não foi possível atualizar do Trello agora.')
    } finally {
      sincronizandoRef.current = false
      setSincronizando(false)
    }
  }, [carregar])

  useEffect(() => {
    sincronizar(false)
    function aoVoltarParaAba() {
      if (document.visibilityState === 'visible' && Date.now() - ultimaTentativaRef.current > 2 * 60_000) sincronizar(false)
    }
    document.addEventListener('visibilitychange', aoVoltarParaAba)
    return () => document.removeEventListener('visibilitychange', aoVoltarParaAba)
  }, [sincronizar])

  // Sincroniza as colunas do escritório quando tasks ou profiles mudam
  useEffect(() => {
    if (view === 'office' && profiles.length > 0) {
      setOfficeCols(getOfficeColumns(separarConcluidos(tarefasVisiveis, listaDeConcluidos(listasMapeadas)).abertas, profiles))
    }
  }, [tarefasVisiveis, profiles, view, listasMapeadas])

  // ── Callbacks ───────────────────────────────────────────────────────────────

  // Mescla por id: com a busca ligada o quadro pessoal só enxerga uma parte dos cartões, e o resto não pode sumir.
  const handleTasksChange = useCallback((updated: KanbanTask[]) => {
    const porId = new Map(updated.map(t => [t.id, t]))
    setTasks(prev => prev.map(t => porId.get(t.id) ?? t))
  }, [])

  const handleEdit = useCallback((task: KanbanTask) => {
    setModalTask(task)
  }, [])

  const handleDelete = useCallback(async (id: string) => {
    setTasks(prev => prev.filter(t => t.id !== id))
    try {
      await deleteTask(id)
    } catch (err) {
      console.error('[KanbanBoard] erro ao excluir tarefa:', err)
      // Recarrega para consistência
      getKanbanTasks().then(data => setTasks(doQuadro(view, data as KanbanTask[])))
    }
  }, [view])

  // Arquivar cards concluídos (qualquer perfil): saem do quadro e ficam em "Ver arquivadas".
  const handleArchive = useCallback(async (ids: string[]) => {
    const alvo = new Set(ids)
    setTasks(prev => prev.filter(t => !alvo.has(t.id)))
    try {
      const respostas = await Promise.all(ids.map(id =>
        fetch(`/api/kanban-tasks/${id}`, {
          method:  'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body:    JSON.stringify({ arquivado: true }),
        }),
      ))
      if (respostas.some(r => !r.ok)) throw new Error('falha ao arquivar')
    } catch (err) {
      console.error('[KanbanBoard] erro ao arquivar:', err)
      // Recarrega para refletir o que realmente foi arquivado
      getKanbanTasks().then(data => setTasks(doQuadro(view, data as KanbanTask[])))
    }
  }, [view])

  // Trocar o status direto no card (quadro estilo Trello, sem colunas de status).
  const handleStatusChange = useCallback((task: KanbanTask, status: KanbanStatus) => {
    if (task.status === status) return
    const anterior = tasks
    const concluido_em = status === 'concluido' ? new Date().toISOString() : null
    setTasks(prev => prev.map(t => t.id === task.id ? { ...t, status, concluido_em } : t))
    fetch(`/api/kanban-tasks/${task.id}`, {
      method:  'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify({ status }),
    }).then(res => { if (!res.ok) setTasks(anterior) }).catch(() => setTasks(anterior))
  }, [tasks])

  // `destino` = coluna já escolhida no formulário; sem ele, o cartão nasce para quem está criando.
  const handleAddTask = useCallback((status: KanbanStatus, destino?: string) => {
    setModalDefaultStatus(status)
    setModalDestino(destino ?? currentUser?.id ?? '')
    setAvisoCriado('')
    setModalTask(null) // null = novo
  }, [currentUser])

  const handleSave = useCallback(async (data: Partial<KanbanTask>) => {
    if (modalTask === null) {
      // Criação — vale o "Para quem" do formulário (inclusive uma lista ou ninguém)
      const newTask = await createTask(data) as KanbanTask
      setTasks(prev => [...prev, newTask])
      const concluidos = listaDeConcluidos(listasMapeadas)
      const coluna = newTask.status === 'concluido' && concluidos
        ? { id: colunaConcluidos(concluidos), nome: concluidos.nome }
        : colunaDoDestino(newTask, profiles)
      if (recolhidas.includes(coluna.id)) salvarRecolhidas(recolhidas.filter(id => id !== coluna.id))
      setAvisoCriado(view === 'office' ? `Cartão criado na coluna ${coluna.nome}, no fim da lista.` : `Cartão criado: ${coluna.nome}.`)
    } else if (modalTask) {
      // Edição
      const updated = await updateTask(modalTask.id, data)
      // mantém o que a resposta não traz (contagem de comentários e anexos)
      setTasks(prev => prev.map(t => t.id === modalTask.id ? { ...t, ...(updated as KanbanTask) } : t))
    }
  }, [modalTask, listasMapeadas, profiles, recolhidas, salvarRecolhidas, view])

  const handleContagem = useCallback((id: string, comentarios: number, anexos: number) => {
    setTasks(prev => prev.map(t => t.id === id
      ? { ...t, kanban_comentarios: [{ count: comentarios }], kanban_anexos: [{ count: anexos }] }
      : t))
  }, [])

  // DnD — quadro pessoal (PersonalBoard gerencia internamente, aqui só sync state)
  const handlePersonalDragStart = useCallback((task: KanbanTask) => {
    setActiveTask(task)
  }, [])

  const handlePersonalDragEnd = useCallback((_event: DragEndEvent) => {
    setActiveTask(null)
    // PersonalBoard já faz o PATCH e chama onTasksChange — sem duplicação.
  }, [])

  // DnD — quadro do escritório (gerenciado aqui)
  function handleOfficeDragStart({ active }: DragStartEvent) {
    setActiveTask(tasks.find(t => t.id === active.id) ?? null)
  }

  function handleOfficeDragEnd(event: DragEndEvent) {
    setActiveTask(null)
    const { active, over } = event
    if (!over || active.id === over.id) return

    const task = tasks.find(t => t.id === active.id)
    if (!task) return

    // Soltar na área vazia da coluna ("pessoa::status") ou em cima de outro card —
    // o destino inclui QUEM é o dono da coluna, então arrastar para a coluna de outra
    // pessoa reatribui o card (antes só o status mudava e o dono era ignorado).
    const destino = resolverDestinoOffice(String(over.id), tasks, profiles.map(p => p.id))
    if (!destino) return

    // Coluna em que o cartão foi solto (a área da coluna ou um cartão que está nela).
    const concluidos = listaDeConcluidos(listasMapeadas)
    const alvo = tasks.find(t => t.id === String(over.id))
    const colunaSolta = String(over.id).includes('::') ? String(over.id).split('::')[0] : alvo ? colunaNaTela(alvo, concluidos) : null
    if (!colunaSolta) return
    const acao = aoSoltar(task, colunaSolta, concluidos, profiles.map(p => p.id))
    if (acao.tipo === 'nada') return
    if (acao.tipo === 'aviso') { setAvisoOrdem(acao.texto); return }
    if (acao.tipo === 'concluir') { setAvisoOrdem(''); handleStatusChange(task, 'concluido'); return }
    if (acao.tipo === 'reabrir') {
      setAvisoOrdem('')
      const antes = tasks
      const mudanca = { status: acao.status, responsavel_id: acao.responsavelId }
      setTasks(prev => prev.map(t => (t.id === task.id ? { ...t, ...mudanca, concluido_em: null } : t)))
      fetch(`/api/kanban-tasks/${task.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(mudanca) })
        .then(r => { if (!r.ok) setTasks(antes) }).catch(() => setTasks(antes))
      return
    }

    const mudouStatus = destino.status !== null && destino.status !== task.status
    const mudouDono   = destino.responsavelId !== null && destino.responsavelId !== task.responsavel_id

    // ── Ordem manual: soltar na coluna (dele ou de outra pessoa) deixa o cartão onde a pessoa pôs ──────────
    if (!mudouStatus) {
      const overId  = String(over.id)
      const sobreId = overId.includes('::') ? null : overId
      const cartaoSobre = sobreId ? tasks.find(t => t.id === sobreId) : undefined
      const colunaDestino = overId.includes('::') ? overId.split('::')[0] : cartaoSobre ? colunaNaTela(cartaoSobre, concluidos) : null
      if (!colunaDestino) return
      const colunaAtual = chaveColuna(task)
      // Para outra pessoa (reatribuir) só se o destino é de fato uma pessoa; listas do Trello e "sem responsável" só reordenam.
      if (colunaDestino !== colunaAtual && !mudouDono) return

      // Coluna ordenada automaticamente: a posição não se escolhe arrastando (e a ordem manual não é sobrescrita).
      if (ordenacaoDaColuna(ordenacao, colunaDestino) !== 'manual') {
        if (!mudouDono) { setAvisoOrdem(AVISO_COLUNA_ORDENADA); return }
        const antes = tasks
        setTasks(prev => prev.map(t => (t.id === task.id ? { ...t, responsavel_id: destino.responsavelId } : t)))
        fetch(`/api/kanban-tasks/${task.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ responsavel_id: destino.responsavelId }) })
          .then(r => { if (!r.ok) setTasks(antes) }).catch(() => setTasks(antes))
        return
      }

      const membros = tasks.filter(t => colunaNaTela(t, concluidos) === colunaDestino).sort(compararTarefas).map(t => ({ id: t.id, ordem: t.ordem }))
      const ordens = calcularOrdens({ cartaoId: task.id, coluna: membros, sobreId })
      if (ordens.length === 0 && !mudouDono) return

      const anterior = tasks
      setTasks(prev => aplicarOrdens(prev.map(t => (t.id === task.id && mudouDono ? { ...t, responsavel_id: destino.responsavelId } : t)), ordens))

      const ordemDoCartao = ordens.find(o => o.id === task.id)?.ordem
      const demais = ordens.filter(o => !(mudouDono && o.id === task.id))
      const pedidos: Promise<boolean>[] = []
      if (mudouDono) {
        pedidos.push(
          fetch(`/api/kanban-tasks/${task.id}`, {
            method:  'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body:    JSON.stringify({ responsavel_id: destino.responsavelId, ...(ordemDoCartao !== undefined ? { ordem: ordemDoCartao } : {}) }),
          }).then(r => r.ok).catch(() => false),
        )
      }
      pedidos.push(salvarOrdens(demais))
      Promise.all(pedidos).then(res => { if (res.some(ok => !ok)) setTasks(anterior) })
      return
    }

    const concluido_em = destino.status === 'concluido' ? new Date().toISOString() : null
    const anterior = tasks

    setTasks(prev => prev.map(t =>
      t.id === task.id
        ? { ...t, ...(destino.status ? { status: destino.status } : {}), concluido_em, ...(mudouDono ? { responsavel_id: destino.responsavelId } : {}) }
        : t,
    ))

    fetch(`/api/kanban-tasks/${task.id}`, {
      method:  'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify({
        status: destino.status,
        ...(mudouDono ? { responsavel_id: destino.responsavelId } : {}),
      }),
    }).then(res => { if (!res.ok) setTasks(anterior) }).catch(() => setTasks(anterior))
  }

  // ── Loading / Erro ──────────────────────────────────────────────────────────

  if (loading) {
    return (
      <div className="flex items-center justify-center rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] py-16 text-[var(--color-ink-3)] text-[13px] shadow-[0_12px_36px_rgba(13,34,53,0.04)]">
        Carregando…
      </div>
    )
  }

  if (erro) {
    return (
      <div className="py-8 px-4 text-[13px] text-red-600 bg-red-50 border border-red-100 rounded-2xl text-center">
        {erro}
      </div>
    )
  }

  const barraBusca = (
    <>
    <div className="flex items-center gap-3 mb-4 flex-wrap">
      <button
        type="button"
        onClick={() => handleAddTask('a_fazer')}
        className="flex items-center gap-1.5 rounded-xl bg-[#0F3D3E] px-3.5 py-2 text-[13px] font-semibold text-white hover:bg-[#145A5B]"
      >
        <Plus size={14} /> Adicionar cartão
      </button>
      <div className="relative w-full max-w-md">
        <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--color-ink-3)] pointer-events-none" />
        <input
          type="search"
          value={busca}
          onChange={e => setBusca(e.target.value)}
          placeholder="Buscar cartão: nº do processo, título, parte, responsável…"
          aria-label="Buscar cartões no Kanban"
          className="w-full rounded-xl border border-[var(--color-border)] bg-white pl-9 pr-9 py-2 text-[13px] text-[var(--color-ink)] placeholder:text-[var(--color-ink-3)] focus:outline-none focus:ring-2 focus:ring-[var(--color-copper)]/40"
        />
        {buscando && (
          <button type="button" onClick={() => setBusca('')} aria-label="Limpar a busca" className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--color-ink-3)] hover:text-[var(--color-ink)]">
            <X size={14} />
          </button>
        )}
      </div>
      {buscando && (
        <span className="text-[12px] text-[var(--color-ink-3)]">
          {tarefasVisiveis.length === 0 ? 'Nenhum cartão encontrado' : `${tarefasVisiveis.length} cartão${tarefasVisiveis.length > 1 ? 'ões' : ''} encontrado${tarefasVisiveis.length > 1 ? 's' : ''}`}
        </span>
      )}
    </div>
    {avisoCriado && (
      <div role="status" className="mb-3 flex items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-[12px] text-emerald-800">
        {avisoCriado}
        <button type="button" onClick={() => setAvisoCriado('')} className="font-semibold">Fechar</button>
      </div>
    )}
    {currentUser?.role !== 'comercial' && <PesquisaProcessos busca={busca} />}
    </>
  )

  // ── Quadro Pessoal ──────────────────────────────────────────────────────────

  if (view === 'personal') {
    if (!currentUser) {
      return (
        <div className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] py-8 text-center text-[13px] text-[var(--color-ink-3)]">
          Usuário não autenticado.
        </div>
      )
    }

    return (
      <>
        {barraBusca}
        <PersonalBoard
          tasks={tarefasVisiveis}
          currentUser={currentUser}
          onTasksChange={handleTasksChange}
          onEdit={handleEdit}
          onDelete={handleDelete}
          onArchive={handleArchive}
          onAddTask={handleAddTask}
          activeTask={activeTask}
          onDragStart={handlePersonalDragStart}
          onDragEnd={handlePersonalDragEnd}
        />
        {modalTask !== undefined && (
          <TaskModal
            task={modalTask}
            profiles={profiles}
            processos={processos}
            destinoInicial={modalDestino}
            listas={listasMapeadas}
            defaultStatus={modalDefaultStatus}
            onClose={() => setModalTask(undefined)}
            onSave={handleSave}
            onContagem={handleContagem}
          />
        )}
      </>
    )
  }

  // ── Quadro do Escritório (estilo Trello: uma coluna por pessoa, lado a lado) ─

  // Concluídos aparecem todos na coluna CONCLUÍDOS; as demais colunas mostram só o que está em aberto.
  const concluidos = listaDeConcluidos(listasMapeadas)
  const { abertas, concluidas } = separarConcluidos(tarefasVisiveis, concluidos)
  const unassignedTasks = getUnassignedTasks(abertas)
  const listCols        = getListColumns(abertas, listasMapeadas)
    .map(c => (concluidos && `__list__${c.key}` === colunaConcluidos(concluidos) ? { ...c, tasks: concluidas } : c))
  const esconderVazios  = ocultarVazios || buscando // buscando: só ficam as colunas com resultado
  const colVisiveis     = esconderVazios ? officeCols.filter(col => col.tasks.length > 0) : officeCols
  const listColsVisiveis = esconderVazios ? listCols.filter(col => col.tasks.length > 0) : listCols
  const mostrarUnassigned = unassignedTasks.length > 0
  // Mesma ordem de colunas do Trello (pessoas e listas intercaladas pela posição da lista)
  const colunasOrdenadas = ordenarColunasTrello(colVisiveis, listColsVisiveis, tarefasVisiveis, listasMapeadas)
  const listasAbertas = new Set(listasParaNovoCartao(listasMapeadas).map(l => l.id))

  return (
    <>
      {barraBusca}
      {(officeCols.length > 0 || listCols.length > 0) && (
        <div className="flex items-center justify-between gap-3 mb-4 flex-wrap">
          <label className="flex items-center gap-2 text-[12px] text-[var(--color-ink-2)] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={ocultarVazios}
              onChange={alternarOcultarVazios}
              className="rounded border-[var(--color-border)]"
            />
            <EyeOff size={13} className="text-[var(--color-ink-3)]" />
            Ocultar quem não tem tarefas
          </label>
          <div className="flex items-center gap-1.5 text-[12px] text-[var(--color-ink-2)]">
            Ordenar todas por
            <SeletorOrdenacao
              valor={ordenacao.padrao}
              onChange={v => salvarOrdenacao({ padrao: v, colunas: {} })}
              titulo="Ordenar todas as colunas"
              className="px-2 py-1 rounded-lg border border-[var(--color-border)] bg-white"
            />
          </div>
          <div className="flex items-center gap-2">
            {(atualizadoEm || avisoSync) && (
              <span className={`text-[11px] ${avisoSync ? 'text-red-600' : 'text-[var(--color-ink-3)]'}`}>
                {avisoSync || `Atualizado às ${atualizadoEm!.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`}
              </span>
            )}
            {podeAtualizarDoTrello(currentUser?.id) && (
              <button
                type="button"
                onClick={() => {
                  if (window.confirm('Isto troca, em TODOS os cartões, o prazo, o status, o responsável e o título pelo que está no Trello, e DESFAZ o que a equipe mudou só aqui. Continuar?')) sincronizar(true)
                }}
                disabled={sincronizando}
                className="flex items-center gap-1.5 text-[12px] font-medium text-[var(--color-ink-2)] px-2.5 py-1.5 rounded-lg border border-[var(--color-border)] bg-white hover:bg-[var(--color-surface-warm)] disabled:opacity-60"
                title="Traz do Trello tudo o que está lá (lista, responsável, prazo, título), inclusive por cima do que foi mudado só aqui. A atualização automática só traz o que mudou no Trello."
              >
                <RefreshCw size={12} className={sincronizando ? 'animate-spin' : ''} />
                {sincronizando ? 'Atualizando…' : 'Atualizar do Trello'}
              </button>
            )}
            <button
              type="button"
              onClick={() => salvarRecolhidas([
                ...officeCols.map(c => c.profile.id),
                ...listCols.map(c => `__list__${c.key}`),
                ...(mostrarUnassigned ? ['__unassigned__'] : []),
              ].filter(id => id !== currentUser?.id))}
              className="text-[12px] font-medium text-[var(--color-ink-2)] px-2.5 py-1.5 rounded-lg border border-[var(--color-border)] bg-white hover:bg-[var(--color-surface-warm)]"
              title="Deixa só a sua coluna aberta; as outras ficam como uma faixa com o nome na vertical"
            >
              Recolher as dos outros
            </button>
            {recolhidas.length > 0 && (
              <button
                type="button"
                onClick={() => salvarRecolhidas([])}
                className="text-[12px] font-medium text-[var(--color-ink-2)] px-2.5 py-1.5 rounded-lg border border-[var(--color-border)] bg-white hover:bg-[var(--color-surface-warm)]"
              >
                Abrir todas
              </button>
            )}
          </div>
          <p className="text-[11px] text-[var(--color-ink-3)]">Arraste para o lado para ver todo mundo · arraste um cartão para outra coluna para trocar o responsável</p>
        </div>
      )}

      {avisoOrdem && (
        <div role="status" className="mb-3 flex items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[12px] text-amber-800">
          {avisoOrdem}
          <button type="button" onClick={() => setAvisoOrdem('')} className="font-semibold">Fechar</button>
        </div>
      )}

      <DndContext
        sensors={sensors}
        collisionDetection={sobOPonteiro}
        onDragStart={handleOfficeDragStart}
        onDragEnd={handleOfficeDragEnd}
      >
        {officeCols.length === 0 ? (
          <div className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] py-16 text-center text-[13px] text-[var(--color-ink-3)]">
            Nenhum colaborador ativo encontrado.
          </div>
        ) : (
          <div className="flex items-start gap-4 overflow-x-auto pb-4">
            {colunasOrdenadas.map(item => item.tipo === 'pessoa' ? (
              <QuadroColuna
                key={item.col.profile.id}
                id={item.col.profile.id}
                nome={item.col.profile.nome}
                cor={getUserColor(item.col.profile, officeCols.findIndex(c => c.profile.id === item.col.profile.id))}
                tasks={item.col.tasks}
                colorMap={colorMap}
                onEdit={handleEdit}
                onDelete={handleDelete}
                onArchive={handleArchive}
                onStatusChange={handleStatusChange}
                recolhida={recolhidas.includes(item.col.profile.id)}
                onToggleRecolher={() => alternarRecolhida(item.col.profile.id)}
                ordenacao={ordenacaoDaColuna(ordenacao, item.col.profile.id)}
                onOrdenar={v => ordenarColuna(item.col.profile.id, v)}
                onAdd={() => handleAddTask('a_fazer', item.col.profile.id)}
              />
            ) : (
              <QuadroColuna
                key={item.col.key}
                id={`__list__${item.col.key}`}
                nome={item.col.nome}
                cor={getUserColor({ id: item.col.key, nome: item.col.nome, cor_kanban: null, role: '' }, officeCols.length + item.indice)}
                tasks={item.col.tasks}
                colorMap={colorMap}
                onEdit={handleEdit}
                onDelete={handleDelete}
                onArchive={handleArchive}
                onStatusChange={handleStatusChange}
                recolhida={recolhidas.includes(`__list__${item.col.key}`)}
                onToggleRecolher={() => alternarRecolhida(`__list__${item.col.key}`)}
                ordenacao={ordenacaoDaColuna(ordenacao, `__list__${item.col.key}`)}
                onOrdenar={v => ordenarColuna(`__list__${item.col.key}`, v)}
                onAdd={listasAbertas.has(item.col.key) ? () => handleAddTask('a_fazer', `__list__${item.col.key}`) : undefined}
              />
            ))}

            {mostrarUnassigned && (
              <QuadroColuna
                id="__unassigned__"
                nome="Sem responsável"
                cor="#9ca3af"
                tasks={unassignedTasks}
                colorMap={colorMap}
                onEdit={handleEdit}
                onDelete={handleDelete}
                onArchive={handleArchive}
                onStatusChange={handleStatusChange}
                recolhida={recolhidas.includes('__unassigned__')}
                onToggleRecolher={() => alternarRecolhida('__unassigned__')}
                ordenacao={ordenacaoDaColuna(ordenacao, '__unassigned__')}
                onOrdenar={v => ordenarColuna('__unassigned__', v)}
                onAdd={() => handleAddTask('a_fazer', '')}
              />
            )}
          </div>
        )}

        <DragOverlay>
          {activeTask && (
            <div className="rotate-1 scale-105 shadow-2xl w-[284px]">
              <KanbanCard
                task={activeTask}
                userColor={colorMap[activeTask.responsavel_id ?? ''] ?? DEFAULT_USER_COLOR}
                onEdit={() => {}}
                onDelete={() => {}}
              />
            </div>
          )}
        </DragOverlay>
      </DndContext>

      {modalTask !== undefined && (
        <TaskModal
          task={modalTask}
          profiles={profiles}
          processos={processos}
          destinoInicial={modalDestino}
          listas={listasMapeadas}
          defaultStatus={modalDefaultStatus}
          onClose={() => setModalTask(undefined)}
          onSave={handleSave}
          onContagem={handleContagem}
        />
      )}
    </>
  )
}
