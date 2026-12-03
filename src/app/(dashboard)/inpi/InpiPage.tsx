'use client'

import { useEffect, useMemo, useState } from 'react'
import { ORDENS_INPI, ORDEM_INPI_PADRAO, ordemInpiValida, ordenarInpi, type OrdemInpi } from '@/lib/inpi/ordenar'
import {
  AlertCircle, Stamp, Plus, Search, X, Loader2, Mail, Phone,
  Clock, CheckCircle2, XCircle, Archive, Ban, Trash2, Send,
} from 'lucide-react'
import { cn, formatDate } from '@/lib/utils'
import type { UserRole } from '@/types'
import type { InpiAndamento, InpiAndamentoTipo, InpiMovimentacao, InpiProcesso, InpiStatus, InpiTipo } from '@/types/inpi'
import { INPI_ANDAMENTO_TIPO_LABEL, INPI_STATUS_LABEL, INPI_TIPO_LABEL, calcularDecenio } from '@/types/inpi'
import { createClient } from '@/lib/supabase/client'

interface ClienteOpcao {
  id: string
  nome: string
  email: string | null
  telefone: string | null
  celular: string | null
}

interface Props {
  initialProcessos: InpiProcesso[]
  clientes: ClienteOpcao[]
  role: UserRole
}

type FormValues = {
  cliente_id: string
  numero_processo: string
  tipo: InpiTipo
  titulo: string
  natureza: string
  classe_nice: string
  procurador: string
  data_deposito: string
  observacoes: string
  prorrogacoes: string
  status: InpiStatus
}

const emptyForm: FormValues = {
  cliente_id: '', numero_processo: '', tipo: 'marca', titulo: '',
  natureza: '', classe_nice: '', procurador: '', data_deposito: '', observacoes: '', prorrogacoes: '0', status: 'em_andamento',
}

const statusCfg: Record<InpiStatus, { label: string; chip: string; dot: string; icon: React.ElementType }> = {
  em_andamento: { label: 'Em andamento', chip: 'bg-blue-50 text-blue-700',    dot: 'bg-blue-400',    icon: Clock },
  concedido:    { label: 'Concedido',    chip: 'bg-emerald-50 text-emerald-700', dot: 'bg-emerald-500', icon: CheckCircle2 },
  extinto:      { label: 'Extinto',      chip: 'bg-red-50 text-red-700',      dot: 'bg-red-500',     icon: XCircle },
  arquivado:    { label: 'Arquivado',    chip: 'bg-zinc-100 text-zinc-600',   dot: 'bg-zinc-400',    icon: Archive },
  indeferido:   { label: 'Indeferido',   chip: 'bg-rose-50 text-rose-700',    dot: 'bg-rose-500',    icon: Ban },
}

function lerMostrarArquivados(): boolean {
  try {
    return localStorage.getItem('pedv:inpi:mostrar-arquivados') === 'true'
  } catch {
    return false
  }
}

export default function InpiPage({ initialProcessos, clientes, role }: Props) {
  const [processos, setProcessos] = useState(initialProcessos)
  const [selectedId, setSelectedId] = useState(initialProcessos[0]?.id ?? '')
  const [modal, setModal] = useState<'novo' | 'editar' | null>(null)
  const [form, setForm] = useState<FormValues>(emptyForm)
  const [status, setStatus] = useState('')
  const [clienteId, setClienteId] = useState('')
  const [busca, setBusca] = useState('')
  // Arquivados ficam escondidos; quem quiser vê-los marca "Mostrar arquivados" (lembra a escolha neste navegador).
  const [mostrarArquivados, setMostrarArquivados] = useState(false)
  useEffect(() => {
    // Preferência pessoal lida só no navegador (evita divergência com o HTML do servidor).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMostrarArquivados(lerMostrarArquivados())
  }, [])
  // Ordem da lista (padrão: alfabética pela marca); a escolha fica guardada neste navegador.
  const [ordem, setOrdem] = useState<OrdemInpi>(ORDEM_INPI_PADRAO)
  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setOrdem(ordemInpiValida(localStorage.getItem('pedv:inpi:ordem')))
    } catch { /* sem preferência */ }
  }, [])
  function mudarOrdem(valor: string) {
    const nova = ordemInpiValida(valor)
    setOrdem(nova)
    try { localStorage.setItem('pedv:inpi:ordem', nova) } catch { /* preferência não persiste */ }
  }
  function alternarArquivados(valor: boolean) {
    setMostrarArquivados(valor)
    try { localStorage.setItem('pedv:inpi:mostrar-arquivados', String(valor)) } catch { /* preferência não persiste */ }
  }
  const [saving, setSaving] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  // Andamentos do escritório (o que o advogado fez) — janela de lançamento.
  const ANDAMENTO_VAZIO = { data_andamento: new Date().toISOString().slice(0, 10), tipo: 'peticao' as InpiAndamentoTipo, titulo: '', descricao: '', protocolo: '', responsavel_id: '', prorrogacao_deferida: false }
  const [andModal, setAndModal] = useState(false)
  const [andForm, setAndForm] = useState(ANDAMENTO_VAZIO)
  const [equipe, setEquipe] = useState<{ id: string; nome: string }[]>([])
  const [movModal, setMovModal] = useState(false)
  const [movForm, setMovForm] = useState({ rpi_data: new Date().toISOString().slice(0, 10), descricao: '', codigo_despacho: '' })
  const [deleteTarget, setDeleteTarget] = useState<InpiProcesso | null>(null)
  const [deleteConfirm, setDeleteConfirm] = useState('')
  const [deleting, setDeleting] = useState(false)

  const podeCriar = role !== 'estagiario'
  const podeExcluir = role === 'socio'
  // Sem o filtro de status explícito, arquivados só aparecem se "Mostrar arquivados" estiver marcado.
  const visiveis = useMemo(
    () => (mostrarArquivados || status === 'arquivado' ? processos : processos.filter(p => p.status !== 'arquivado')),
    [processos, mostrarArquivados, status],
  )
  const qtdArquivados = useMemo(() => processos.filter(p => p.status === 'arquivado').length, [processos])
  const filtrados = useMemo(() => {
    return visiveis.filter(p => {
      if (status && p.status !== status) return false
      if (clienteId && p.cliente_id !== clienteId) return false
      const haystack = `${p.titulo} ${p.numero_processo} ${p.cliente?.nome ?? ''}`.toLowerCase()
      if (busca && !haystack.includes(busca.toLowerCase())) return false
      return true
    })
  }, [visiveis, status, clienteId, busca])
  const ordenados = useMemo(() => ordenarInpi(filtrados, ordem), [filtrados, ordem])
  const selected = processos.find(p => p.id === selectedId) ?? ordenados[0] ?? processos[0] ?? null

  // Tudo vira "andamento": o que o escritório fez + as publicações da RPI do processo, do mais novo ao mais antigo.
  type ItemLinha =
    | { kind: 'andamento'; id: string; data: string; criado: string; a: InpiAndamento }
    | { kind: 'rpi'; id: string; data: string; criado: string; m: InpiMovimentacao }
  const linhaDoTempo = useMemo<ItemLinha[]>(() => {
    const itens: ItemLinha[] = [
      ...(selected?.andamentos ?? []).map(a => ({ kind: 'andamento' as const, id: `a-${a.id}`, data: a.data_andamento, criado: a.created_at, a })),
      ...(selected?.movimentacoes ?? []).map(m => ({ kind: 'rpi' as const, id: `m-${m.id}`, data: m.rpi_data, criado: m.created_at, m })),
    ]
    return itens.sort((x, y) => (y.data.localeCompare(x.data)) || (y.criado.localeCompare(x.criado)))
  }, [selected?.andamentos, selected?.movimentacoes])

  const metricas = useMemo(() => {
    const total = visiveis.length
    const andamento = visiveis.filter(p => p.status === 'em_andamento').length
    const concedidos = visiveis.filter(p => p.status === 'concedido').length
    let vencendo = 0
    let expirados = 0
    for (const p of visiveis) {
      if (p.status !== 'concedido' || !p.data_concessao || p.nao_acompanhar) continue
      const d = calcularDecenio(p.data_concessao, p.prorrogacoes)
      if (d.expirado) expirados += 1
      else if (d.janelaRenovacao || d.janelaMulta) vencendo += 1
    }
    return { total, andamento, concedidos, vencendo, expirados }
  }, [visiveis])

  async function createProcesso() {
    setSaving(true)
    setError(null)
    const res = await fetch('/api/inpi', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...form, status: undefined, cliente_id: form.cliente_id || null }),
    })
    const data = await res.json().catch(() => ({}))
    setSaving(false)
    if (!res.ok) { setError(data.error ?? 'Erro ao criar processo INPI.'); return }
    setProcessos(prev => [data, ...prev])
    setSelectedId(data.id)
    setForm(emptyForm)
    setModal(null)
  }

  async function salvarEdicao() {
    if (!selected) return
    setSaving(true)
    setError(null)
    const res = await fetch(`/api/inpi/${selected.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...form, cliente_id: form.cliente_id || null }),
    })
    const data = await res.json().catch(() => ({}))
    setSaving(false)
    if (!res.ok) { setError(data.error ?? 'Erro ao salvar.'); return }
    setProcessos(prev => prev.map(p => p.id === data.id ? { ...data, movimentacoes: p.movimentacoes, andamentos: p.andamentos } : p))
    setModal(null)
  }

  async function alternarNaoAcompanhar(p: InpiProcesso) {
    let motivo = ''
    if (!p.nao_acompanhar) {
      const resposta = window.prompt('Por que não acompanhar mais? (ex.: cliente não vai renovar o decênio)', '')
      if (resposta === null) return
      motivo = resposta.trim()
    }
    setBusyId(p.id)
    setError(null)
    const res = await fetch(`/api/inpi/${p.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nao_acompanhar: !p.nao_acompanhar, nao_acompanhar_motivo: motivo }),
    })
    const data = await res.json().catch(() => ({}))
    setBusyId(null)
    if (!res.ok) { setError(data.error ?? 'Não foi possível salvar.'); return }
    setProcessos(prev => prev.map(x => x.id === data.id ? { ...data, movimentacoes: x.movimentacoes, andamentos: x.andamentos } : x))
  }

  function abrirEdicao() {
    if (!selected) return
    setForm({
      cliente_id: selected.cliente_id ?? '',
      numero_processo: selected.numero_processo,
      tipo: selected.tipo,
      titulo: selected.titulo,
      natureza: selected.natureza ?? '',
      classe_nice: selected.classe_nice ?? '',
      procurador: selected.procurador ?? '',
      data_deposito: selected.data_deposito ?? '',
      observacoes: selected.observacoes ?? '',
      prorrogacoes: String(selected.prorrogacoes ?? 0),
      status: selected.status,
    })
    setModal('editar')
  }

  async function registrarMovimentacao() {
    if (!selected) return
    setSaving(true)
    setError(null)
    const res = await fetch(`/api/inpi/${selected.id}/movimentacoes`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(movForm),
    })
    const data = await res.json().catch(() => ({}))
    setSaving(false)
    if (!res.ok) { setError(data.error ?? 'Erro ao registrar movimentação.'); return }
    setProcessos(prev => prev.map(p => p.id === selected.id
      ? { ...p, movimentacoes: [data, ...(p.movimentacoes ?? [])] }
      : p))
    setMovForm({ rpi_data: new Date().toISOString().slice(0, 10), descricao: '', codigo_despacho: '' })
    setMovModal(false)
    // Se o lançamento indicou concessão, o backend já atualizou o processo —
    // busca de novo pra refletir status/data_concessao sem esperar reload.
    if (/concess[ãa]o de registro/i.test(movForm.descricao) || movForm.codigo_despacho.trim().toUpperCase() === 'IPAS158') {
      const r = await fetch(`/api/inpi/${selected.id}`)
      const atualizado = await r.json().catch(() => null)
      if (r.ok && atualizado) setProcessos(prev => prev.map(p => p.id === selected.id ? { ...atualizado } : p))
    }
  }

  async function abrirAndamento(preset: Partial<typeof ANDAMENTO_VAZIO> = {}) {
    setAndForm({ ...ANDAMENTO_VAZIO, data_andamento: new Date().toISOString().slice(0, 10), ...preset })
    setAndModal(true)
    if (equipe.length === 0) {
      const { data } = await createClient().rpc('perfis_equipe')
      setEquipe(((data ?? []) as { id: string; nome: string }[]).map(p => ({ id: p.id, nome: p.nome })))
    }
  }

  async function registrarAndamento() {
    if (!selected) return
    setSaving(true)
    setError(null)
    const res = await fetch(`/api/inpi/${selected.id}/andamentos`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...andForm, responsavel_id: andForm.responsavel_id || null }),
    })
    const data = await res.json().catch(() => ({}))
    setSaving(false)
    if (!res.ok) { setError(data.error ?? 'Erro ao registrar andamento.'); return }
    const { prorrogacoes, aviso, ...andamento } = data as InpiAndamento & { prorrogacoes?: number | null; aviso?: string }
    setProcessos(prev => prev.map(p => p.id === selected.id
      ? { ...p, andamentos: [andamento, ...(p.andamentos ?? [])], prorrogacoes: prorrogacoes ?? p.prorrogacoes }
      : p))
    setAndModal(false)
    if (aviso) setError(aviso)
  }

  async function apagarAndamento(a: InpiAndamento) {
    if (!selected || !window.confirm(`Apagar o andamento "${a.titulo}"? Isso é definitivo.`)) return
    const res = await fetch(`/api/inpi/${selected.id}/andamentos/${a.id}`, { method: 'DELETE' })
    if (!res.ok) { const d = await res.json().catch(() => ({})); setError(d.error ?? 'Não foi possível apagar.'); return }
    setProcessos(prev => prev.map(p => p.id === selected.id
      ? { ...p, andamentos: (p.andamentos ?? []).filter(x => x.id !== a.id), prorrogacoes: a.prorrogacao_deferida ? Math.max(0, p.prorrogacoes - 1) : p.prorrogacoes }
      : p))
  }

  async function excluir() {
    if (!deleteTarget || deleteConfirm !== 'EXCLUIR') return
    setDeleting(true)
    setError(null)
    const res = await fetch(`/api/inpi/${deleteTarget.id}`, { method: 'DELETE' })
    setDeleting(false)
    if (!res.ok) {
      const data = await res.json().catch(() => ({}))
      setError(data.error ?? 'Não foi possível excluir.')
      return
    }
    const next = processos.filter(p => p.id !== deleteTarget.id)
    setProcessos(next)
    setSelectedId(current => current === deleteTarget.id ? next[0]?.id ?? '' : current)
    setDeleteTarget(null)
    setDeleteConfirm('')
  }

  return (
    <div className="space-y-5 max-w-[1800px]">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-semibold text-[#0f1923] tracking-tight flex items-center gap-2">
            <Stamp size={21} className="text-[#145A5B]" />
            INPI
          </h1>
          <p className="text-[13px] text-[#7a8899] mt-0.5">Marcas acompanhadas junto ao INPI — decênio, publicações da RPI e contato do cliente.</p>
        </div>
        {podeCriar && (
          <button onClick={() => { setForm(emptyForm); setModal('novo') }} className="inline-flex items-center gap-2 px-3 py-2 bg-[#0F3D3E] hover:bg-[#145A5B] text-white text-[13px] font-medium rounded-lg">
            <Plus size={15} />
            Nova marca
          </button>
        )}
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[13px] text-rose-700">
          <AlertCircle size={16} className="mt-0.5" />
          <span>{error}</span>
          <button onClick={() => setError(null)} className="ml-auto"><X size={14} /></button>
        </div>
      )}

      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        <Metric label="Total" value={String(metricas.total)} />
        <Metric label="Em andamento" value={String(metricas.andamento)} />
        <Metric label="Concedidas" value={String(metricas.concedidos)} />
        <Metric label="Decênio vencendo" value={String(metricas.vencendo)} tone={metricas.vencendo > 0 ? 'warn' : undefined} />
        <Metric label="Vencidas" value={String(metricas.expirados)} tone={metricas.expirados > 0 ? 'danger' : undefined} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_380px] gap-4 items-start">
        <section className="space-y-3">
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-[#e8edf2] bg-white p-3">
            <div className="relative flex-1 min-w-[220px]">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#9ca3af]" />
              <input value={busca} onChange={e => setBusca(e.target.value)} placeholder="Buscar por marca, número ou cliente" className="w-full pl-9 pr-3 py-2 rounded-lg border border-[#d8dee8] text-[13px] outline-none focus:ring-2 focus:ring-[#0F3D3E]/15" />
            </div>
            <select value={status} onChange={e => setStatus(e.target.value)} className="px-3 py-2 rounded-lg border border-[#d8dee8] text-[13px] bg-white">
              <option value="">Todos status</option>
              {Object.entries(INPI_STATUS_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
            <select value={clienteId} onChange={e => setClienteId(e.target.value)} className="px-3 py-2 rounded-lg border border-[#d8dee8] text-[13px] bg-white max-w-[220px]">
              <option value="">Todos clientes</option>
              {clientes.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
            </select>
            <select value={ordem} onChange={e => mudarOrdem(e.target.value)} aria-label="Ordenar por" className="px-3 py-2 rounded-lg border border-[#d8dee8] text-[13px] bg-white">
              {ORDENS_INPI.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
            </select>
            <label className="flex items-center gap-2 text-[12px] text-[#5b6776] cursor-pointer select-none">
              <input type="checkbox" checked={mostrarArquivados} onChange={e => alternarArquivados(e.target.checked)} className="rounded border-[#d8dee8]" />
              Mostrar arquivados{qtdArquivados > 0 ? ` (${qtdArquivados})` : ''}
            </label>
          </div>

          <div className="overflow-hidden rounded-lg border border-[#e8edf2] bg-white">
            <table className="w-full text-left">
              <thead className="bg-[#F7F9F9] text-[11px] uppercase tracking-wide text-[#7a8899]">
                <tr>
                  <th className="px-4 py-3 font-semibold">Marca</th>
                  <th className="px-4 py-3 font-semibold">Nº processo</th>
                  <th className="px-4 py-3 font-semibold">Cliente</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold">Decênio</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eef2f5]">
                {ordenados.map(p => (
                  <tr key={p.id} onClick={() => setSelectedId(p.id)} className={cn('cursor-pointer hover:bg-[#F7F9F9]', selected?.id === p.id && 'bg-[#eef7f7]')}>
                    <td className="px-4 py-3">
                      <p className="text-[13px] font-medium text-[#0f1923]">{p.titulo}</p>
                      <p className="text-[12px] text-[#7a8899]">{INPI_TIPO_LABEL[p.tipo]}</p>
                    </td>
                    <td className="px-4 py-3 text-[13px] text-[#34495e]">{p.numero_processo}</td>
                    <td className="px-4 py-3 text-[13px] text-[#34495e]">{p.cliente?.nome ?? '—'}</td>
                    <td className="px-4 py-3"><StatusChip status={p.status} /></td>
                    <td className="px-4 py-3"><DecenioBadge processo={p} /></td>
                  </tr>
                ))}
                {filtrados.length === 0 && (
                  <tr><td colSpan={5} className="px-4 py-10 text-center text-[13px] text-[#7a8899]">Nenhum processo INPI encontrado.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        <aside className="rounded-lg border border-[#e8edf2] bg-white p-4 space-y-4">
          {selected ? (
            <>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[12px] text-[#7a8899]">{INPI_TIPO_LABEL[selected.tipo]}</p>
                  <h2 className="text-[16px] font-semibold text-[#0f1923] mt-0.5">{selected.titulo}</h2>
                  <p className="text-[12px] text-[#7a8899] mt-0.5">Nº {selected.numero_processo}</p>
                </div>
                <StatusChip status={selected.status} />
              </div>

              {selected.status === 'concedido' && selected.data_concessao && (
                <DecenioCard
                  processo={selected}
                  onDecenioPago={podeCriar ? () => abrirAndamento({
                    tipo: 'prorrogacao',
                    titulo: 'Decênio pago — prorrogação do registro',
                    prorrogacao_deferida: true,
                  }) : undefined}
                />
              )}

              <div className="rounded-lg bg-[#F7F9F9] border border-[#e8edf2] p-3 space-y-2">
                <p className="text-[12px] font-semibold text-[#34495e]">Cliente</p>
                <p className="text-[13px] font-medium text-[#0f1923]">{selected.cliente?.nome ?? 'Sem cliente vinculado'}</p>
                {selected.cliente?.email && (
                  <p className="flex items-center gap-1.5 text-[12px] text-[#5b6776]"><Mail size={13} />{selected.cliente.email}</p>
                )}
                {(selected.cliente?.telefone || selected.cliente?.celular) && (
                  <p className="flex items-center gap-1.5 text-[12px] text-[#5b6776]"><Phone size={13} />{selected.cliente.celular || selected.cliente.telefone}</p>
                )}
                {!selected.cliente && <p className="text-[12px] text-[#9aa5b1]">Edite o processo para vincular um cliente.</p>}
              </div>

              <div className="grid grid-cols-2 gap-3 text-[13px]">
                <Info label="Natureza" value={selected.natureza || '—'} />
                <Info label="Classe (Nice)" value={selected.classe_nice || '—'} />
                <Info label="Procurador" value={selected.procurador || '—'} />
                <Info label="Depósito" value={selected.data_deposito ? formatDate(selected.data_deposito) : '—'} />
              </div>

              {selected.observacoes && (
                <div>
                  <p className="text-[12px] font-medium text-[#7a8899] mb-1">Observações</p>
                  <p className="text-[13px] text-[#34495e] whitespace-pre-wrap">{selected.observacoes}</p>
                </div>
              )}

              <div className="pt-2 border-t border-[#eef2f5]">
                <div className="flex items-center justify-between gap-2 mb-2 flex-wrap">
                  <p className="text-[12px] font-semibold text-[#34495e]">Andamentos</p>
                  {podeCriar && (
                    <div className="flex items-center gap-2">
                      <button onClick={() => setMovModal(true)} className="text-[12px] text-[#145A5B] font-medium hover:underline" title="Lançar à mão uma publicação da RPI">+ Publicação (RPI)</button>
                      <button onClick={() => abrirAndamento()} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#0F3D3E] text-white text-[12px] font-medium hover:bg-[#145A5B]">
                        <Plus size={13} /> Andamento
                      </button>
                    </div>
                  )}
                </div>
                <p className="text-[11px] text-[#9aa5b1] mb-2">As publicações da RPI aparecem aqui junto com o que o escritório fez.</p>
                <div className="space-y-2 max-h-[420px] overflow-y-auto">
                  {linhaDoTempo.map(item => item.kind === 'andamento' ? (
                    <div key={item.id} className="rounded-lg border border-[#eef2f5] px-3 py-2">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-[11px] font-medium text-[#7a8899]">{formatDate(item.a.data_andamento)}{item.a.protocolo ? ` · Prot. ${item.a.protocolo}` : ''}</p>
                        <div className="flex items-center gap-1.5">
                          <span className="text-[10px] px-1.5 py-0.5 rounded-md font-medium bg-teal-50 text-teal-700">{INPI_ANDAMENTO_TIPO_LABEL[item.a.tipo] ?? item.a.tipo}</span>
                          {podeExcluir && (
                            <button onClick={() => apagarAndamento(item.a)} title="Apagar andamento" className="text-[#9aa5b1] hover:text-rose-600"><Trash2 size={12} /></button>
                          )}
                        </div>
                      </div>
                      <p className="text-[13px] font-medium text-[#0f1923] mt-1">{item.a.titulo}</p>
                      {item.a.prorrogacao_deferida && <p className="text-[11px] font-semibold text-emerald-700 mt-0.5">Prorrogação deferida (+10 anos de vigência)</p>}
                      {item.a.descricao && <p className="text-[12px] text-[#34495e] mt-1 whitespace-pre-wrap">{item.a.descricao}</p>}
                      <p className="text-[11px] text-[#9aa5b1] mt-1">
                        {item.a.responsavel_nome ? `Responsável: ${item.a.responsavel_nome}` : ''}{item.a.responsavel_nome && item.a.criado_por_nome ? ' · ' : ''}{item.a.criado_por_nome ? `Lançado por ${item.a.criado_por_nome}` : ''}
                      </p>
                    </div>
                  ) : (
                    <div key={item.id} className="rounded-lg border border-sky-100 bg-sky-50/40 px-3 py-2">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-[11px] font-medium text-[#7a8899]">{formatDate(item.m.rpi_data)}{item.m.rpi_numero ? ` · RPI ${item.m.rpi_numero}` : ''}</p>
                        <span className="text-[10px] px-1.5 py-0.5 rounded-md font-medium bg-sky-100 text-sky-800">
                          {item.m.origem === 'rpi_auto' ? 'Publicação INPI (RPI)' : 'Publicação INPI (lançada à mão)'}
                        </span>
                      </div>
                      <p className="text-[13px] font-medium text-[#0f1923] mt-1">{item.m.descricao}</p>
                      {item.m.codigo_despacho && <p className="text-[11px] text-[#7a8899] mt-0.5">Despacho {item.m.codigo_despacho}</p>}
                    </div>
                  ))}
                  {(selected.andamentos === undefined || selected.movimentacoes === undefined) && <p className="text-[12px] text-[#9aa5b1]">Carregando…</p>}
                  {selected.andamentos !== undefined && selected.movimentacoes !== undefined && linhaDoTempo.length === 0 && (
                    <p className="text-[12px] text-[#9aa5b1]">Nenhum andamento registrado ainda.</p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-2 pt-2 border-t border-[#eef2f5]">
                {podeCriar && (
                  <button onClick={abrirEdicao} className="inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-[#d8dee8] text-[#34495e] text-[13px] font-medium hover:bg-[#F7F9F9]">
                    Editar processo
                  </button>
                )}
                {podeCriar && (
                  <button
                    onClick={() => alternarNaoAcompanhar(selected)}
                    disabled={busyId === selected.id}
                    className="inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-[#d8dee8] text-[#34495e] text-[13px] font-medium hover:bg-[#F7F9F9] disabled:opacity-60"
                  >
                    {selected.nao_acompanhar ? 'Voltar a acompanhar' : 'Marcar como "não acompanhar"'}
                  </button>
                )}
                {podeExcluir && (
                  <button onClick={() => { setDeleteTarget(selected); setDeleteConfirm('') }} className="inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-rose-200 text-rose-700 text-[13px] font-medium hover:bg-rose-50">
                    <Trash2 size={15} />
                    Excluir processo
                  </button>
                )}
              </div>
            </>
          ) : (
            <div className="py-12 text-center text-[13px] text-[#7a8899]">Nenhum processo cadastrado ainda.</div>
          )}
        </aside>
      </div>

      {(modal === 'novo' || modal === 'editar') && (
        <div className="fixed inset-0 z-50 bg-black/25 flex items-center justify-center p-4">
          <div className="w-full max-w-2xl rounded-lg bg-white shadow-xl border border-[#e8edf2]">
            <div className="px-5 py-4 border-b border-[#eef2f5] flex items-center justify-between">
              <h2 className="text-[16px] font-semibold text-[#0f1923]">{modal === 'novo' ? 'Nova marca' : 'Editar processo INPI'}</h2>
              <button onClick={() => setModal(null)}><X size={18} /></button>
            </div>
            <div className="p-5">
              <ProcessoForm form={form} setForm={setForm} clientes={clientes} editando={modal === 'editar'} />
            </div>
            <div className="px-5 py-4 border-t border-[#eef2f5] flex justify-end gap-2">
              <button onClick={() => setModal(null)} className="px-3 py-2 rounded-lg border border-[#d8dee8] text-[13px]">Cancelar</button>
              <button onClick={modal === 'novo' ? createProcesso : salvarEdicao} disabled={saving} className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-[#0F3D3E] text-white text-[13px] font-medium disabled:opacity-60">
                {saving && <Loader2 size={15} className="animate-spin" />}
                Salvar
              </button>
            </div>
          </div>
        </div>
      )}

      {andModal && (
        <div className="fixed inset-0 z-50 bg-black/25 flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-lg bg-white shadow-xl border border-[#e8edf2] max-h-[92vh] overflow-y-auto">
            <div className="px-5 py-4 border-b border-[#eef2f5] flex items-center justify-between">
              <h2 className="text-[16px] font-semibold text-[#0f1923]">Novo andamento — {selected?.titulo}</h2>
              <button onClick={() => setAndModal(false)}><X size={18} /></button>
            </div>
            <div className="p-5 space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="text-[12px] font-medium text-[#34495e]">Data</span>
                  <input type="date" value={andForm.data_andamento} onChange={e => setAndForm(f => ({ ...f, data_andamento: e.target.value }))} className="w-full px-3 py-2 rounded-lg border border-[#d8dee8] text-[13px]" />
                </label>
                <label className="block space-y-1">
                  <span className="text-[12px] font-medium text-[#34495e]">Tipo</span>
                  <select value={andForm.tipo} onChange={e => setAndForm(f => ({ ...f, tipo: e.target.value as InpiAndamentoTipo, prorrogacao_deferida: false }))} className="w-full px-3 py-2 rounded-lg border border-[#d8dee8] text-[13px] bg-white">
                    {(Object.keys(INPI_ANDAMENTO_TIPO_LABEL) as InpiAndamentoTipo[]).map(t => <option key={t} value={t}>{INPI_ANDAMENTO_TIPO_LABEL[t]}</option>)}
                  </select>
                </label>
              </div>
              <label className="block space-y-1">
                <span className="text-[12px] font-medium text-[#34495e]">Título *</span>
                <input value={andForm.titulo} onChange={e => setAndForm(f => ({ ...f, titulo: e.target.value }))} placeholder="Ex.: Protocolada prorrogação do registro (prazo ordinário)" className="w-full px-3 py-2 rounded-lg border border-[#d8dee8] text-[13px]" />
              </label>
              <label className="block space-y-1">
                <span className="text-[12px] font-medium text-[#34495e]">Nº do protocolo (se houver)</span>
                <input value={andForm.protocolo} onChange={e => setAndForm(f => ({ ...f, protocolo: e.target.value }))} placeholder="Ex.: 800260222875" className="w-full px-3 py-2 rounded-lg border border-[#d8dee8] text-[13px]" />
              </label>
              <label className="block space-y-1">
                <span className="text-[12px] font-medium text-[#34495e]">O que foi feito</span>
                <textarea value={andForm.descricao} onChange={e => setAndForm(f => ({ ...f, descricao: e.target.value }))} rows={4} className="w-full px-3 py-2 rounded-lg border border-[#d8dee8] text-[13px] resize-none" />
              </label>
              <label className="block space-y-1">
                <span className="text-[12px] font-medium text-[#34495e]">Responsável</span>
                <select value={andForm.responsavel_id} onChange={e => setAndForm(f => ({ ...f, responsavel_id: e.target.value }))} className="w-full px-3 py-2 rounded-lg border border-[#d8dee8] text-[13px] bg-white">
                  <option value="">—</option>
                  {equipe.map(p => <option key={p.id} value={p.id}>{p.nome}</option>)}
                </select>
              </label>
              {andForm.tipo === 'prorrogacao' && (
                <label className="flex items-start gap-2 rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-2 text-[12px] text-emerald-900 cursor-pointer">
                  <input type="checkbox" checked={andForm.prorrogacao_deferida} onChange={e => setAndForm(f => ({ ...f, prorrogacao_deferida: e.target.checked }))} className="mt-0.5" />
                  <span>A prorrogação foi <strong>deferida</strong>. Soma mais 10 anos à vigência do registro (hoje: {selected?.prorrogacoes ?? 0} prorrogação{(selected?.prorrogacoes ?? 0) === 1 ? '' : 'ões'} concedida{(selected?.prorrogacoes ?? 0) === 1 ? '' : 's'}).</span>
                </label>
              )}
            </div>
            <div className="px-5 py-4 border-t border-[#eef2f5] flex justify-end gap-2">
              <button onClick={() => setAndModal(false)} className="px-3 py-2 rounded-lg border border-[#d8dee8] text-[13px]">Cancelar</button>
              <button onClick={registrarAndamento} disabled={saving || !andForm.titulo.trim() || !andForm.data_andamento} className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-[#0F3D3E] text-white text-[13px] font-medium disabled:opacity-60">
                {saving && <Loader2 size={15} className="animate-spin" />}
                Registrar andamento
              </button>
            </div>
          </div>
        </div>
      )}

      {movModal && (
        <div className="fixed inset-0 z-50 bg-black/25 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-lg bg-white shadow-xl border border-[#e8edf2]">
            <div className="px-5 py-4 border-b border-[#eef2f5] flex items-center justify-between">
              <h2 className="text-[16px] font-semibold text-[#0f1923]">Registrar movimentação</h2>
              <button onClick={() => setMovModal(false)}><X size={18} /></button>
            </div>
            <div className="p-5 space-y-3">
              <label className="block space-y-1">
                <span className="text-[12px] font-medium text-[#34495e]">Data da publicação (RPI)</span>
                <input type="date" value={movForm.rpi_data} onChange={e => setMovForm(prev => ({ ...prev, rpi_data: e.target.value }))} className="w-full px-3 py-2 rounded-lg border border-[#d8dee8] text-[13px]" />
              </label>
              <label className="block space-y-1">
                <span className="text-[12px] font-medium text-[#34495e]">Descrição do despacho</span>
                <input value={movForm.descricao} onChange={e => setMovForm(prev => ({ ...prev, descricao: e.target.value }))} placeholder="Ex.: Concessão de registro" className="w-full px-3 py-2 rounded-lg border border-[#d8dee8] text-[13px]" />
              </label>
              <label className="block space-y-1">
                <span className="text-[12px] font-medium text-[#34495e]">Código do despacho (opcional)</span>
                <input value={movForm.codigo_despacho} onChange={e => setMovForm(prev => ({ ...prev, codigo_despacho: e.target.value }))} placeholder="Ex.: IPAS158" className="w-full px-3 py-2 rounded-lg border border-[#d8dee8] text-[13px]" />
              </label>
            </div>
            <div className="px-5 py-4 border-t border-[#eef2f5] flex justify-end gap-2">
              <button onClick={() => setMovModal(false)} className="px-3 py-2 rounded-lg border border-[#d8dee8] text-[13px]">Cancelar</button>
              <button onClick={registrarMovimentacao} disabled={saving} className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-[#0F3D3E] text-white text-[13px] font-medium disabled:opacity-60">
                {saving && <Loader2 size={15} className="animate-spin" />}
                <Send size={14} />
                Registrar
              </button>
            </div>
          </div>
        </div>
      )}

      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-black/25 flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-lg bg-white shadow-xl border border-[#e8edf2]">
            <div className="px-5 py-4 border-b border-[#eef2f5] flex items-center justify-between">
              <h2 className="text-[16px] font-semibold text-[#0f1923]">Excluir processo INPI</h2>
              <button onClick={() => setDeleteTarget(null)} disabled={deleting}><X size={18} /></button>
            </div>
            <div className="p-5 space-y-4">
              <div className="rounded-lg border border-rose-100 bg-rose-50 px-3 py-2 text-[13px] text-rose-700">
                Esta ação não poderá ser desfeita — o histórico de movimentações também será apagado.
              </div>
              <p className="text-[13px] text-[#34495e]"><span className="font-medium">{deleteTarget.titulo}</span> — nº {deleteTarget.numero_processo}</p>
              <label className="block space-y-1">
                <span className="text-[12px] font-medium text-[#34495e]">Digite EXCLUIR para confirmar</span>
                <input value={deleteConfirm} onChange={e => setDeleteConfirm(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#d8dee8] text-[13px]" />
              </label>
            </div>
            <div className="px-5 py-4 border-t border-[#eef2f5] flex justify-end gap-2">
              <button onClick={() => setDeleteTarget(null)} disabled={deleting} className="px-3 py-2 rounded-lg border border-[#d8dee8] text-[13px]">Cancelar</button>
              <button onClick={excluir} disabled={deleting || deleteConfirm !== 'EXCLUIR'} className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-rose-700 text-white text-[13px] font-medium disabled:opacity-60">
                {deleting ? <Loader2 size={15} className="animate-spin" /> : <Trash2 size={15} />}
                Excluir
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function Metric({ label, value, tone }: { label: string; value: string; tone?: 'warn' | 'danger' }) {
  return (
    <div className={cn(
      'rounded-lg border p-4',
      tone === 'danger' ? 'border-rose-200 bg-rose-50' : tone === 'warn' ? 'border-amber-200 bg-amber-50' : 'border-[#e8edf2] bg-white',
    )}>
      <p className="text-[12px] text-[#7a8899]">{label}</p>
      <p className={cn('text-[20px] font-semibold mt-1', tone === 'danger' ? 'text-rose-700' : tone === 'warn' ? 'text-amber-700' : 'text-[#0f1923]')}>{value}</p>
    </div>
  )
}

function StatusChip({ status }: { status: InpiStatus }) {
  const cfg = statusCfg[status]
  return (
    <span className={cn('inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-[11px] font-medium', cfg.chip)}>
      <span className={cn('w-1.5 h-1.5 rounded-full', cfg.dot)} />
      {cfg.label}
    </span>
  )
}

function DecenioBadge({ processo }: { processo: InpiProcesso }) {
  if (processo.status !== 'concedido' || !processo.data_concessao) return <span className="text-[12px] text-[#9aa5b1]">—</span>
  const d = calcularDecenio(processo.data_concessao, processo.prorrogacoes)
  if (processo.nao_acompanhar) return <span className="inline-flex flex-col text-[11px]"><span className="text-[#7a8899]">{formatDate(d.vencimento.toISOString())}</span><span className="font-semibold text-zinc-600">Não acompanhar</span></span>
  if (d.expirado) return <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-1.5 py-0.5 rounded-full bg-red-100 text-red-700"><AlertCircle size={10} />Vencido</span>
  if (d.janelaMulta) return <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-1.5 py-0.5 rounded-full bg-orange-100 text-orange-700"><AlertCircle size={10} />Prazo de multa</span>
  if (d.janelaRenovacao) return <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-700"><Clock size={10} />Renovar até {formatDate(d.vencimento.toISOString())}</span>
  return <span className="text-[12px] text-[#7a8899]">{formatDate(d.vencimento.toISOString())}</span>
}

function DecenioCard({ processo, onDecenioPago }: { processo: InpiProcesso; onDecenioPago?: () => void }) {
  if (!processo.data_concessao) return null
  const d = calcularDecenio(processo.data_concessao, processo.prorrogacoes)
  if (processo.nao_acompanhar) {
    return (
      <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-3">
        <p className="text-[12px] font-semibold text-zinc-700">Não acompanhar — decênio em {formatDate(d.vencimento.toISOString())}</p>
        <p className="text-[12px] text-[#5b6776] mt-1">{processo.nao_acompanhar_motivo || 'Marcado para não acompanhar.'} Não entra nos alertas de decênio nem na leitura da RPI.</p>
      </div>
    )
  }
  const tone = d.expirado ? 'danger' : (d.janelaMulta || d.janelaRenovacao) ? 'warn' : 'ok'
  return (
    <div className={cn(
      'rounded-lg border p-3',
      tone === 'danger' ? 'border-rose-200 bg-rose-50' : tone === 'warn' ? 'border-amber-200 bg-amber-50' : 'border-[#e8edf2] bg-[#F7F9F9]',
    )}>
      <p className={cn('text-[12px] font-semibold', tone === 'danger' ? 'text-rose-700' : tone === 'warn' ? 'text-amber-700' : 'text-[#34495e]')}>
        Decênio {d.expirado ? 'vencido' : 'vence'} em {formatDate(d.vencimento.toISOString())}
      </p>
      <p className="text-[12px] text-[#5b6776] mt-1">
        {d.expirado
          ? 'Prazo de renovação com multa já passou — registro extinto.'
          : d.janelaMulta
            ? 'Vencido, mas ainda dá pra renovar pagando multa (até 6 meses após o vencimento).'
            : d.janelaRenovacao
              ? `Faltam ${d.diasRestantes} dias — já pode pedir a renovação.`
              : `Faltam ${d.diasRestantes} dias (renovação abre 1 ano antes do vencimento).`}
      </p>
      {onDecenioPago && (d.expirado || d.janelaMulta || d.janelaRenovacao) && (
        <button onClick={onDecenioPago} className="mt-2 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white border border-[#d8dee8] text-[12px] font-medium text-[#0F3D3E] hover:bg-[#F7F9F9]">
          <CheckCircle2 size={13} /> O decênio já foi pago — registrar renovação
        </button>
      )}
    </div>
  )
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-[#F7F9F9] px-3 py-2">
      <p className="text-[11px] text-[#7a8899]">{label}</p>
      <p className="text-[13px] font-medium text-[#0f1923] truncate">{value}</p>
    </div>
  )
}

function ProcessoForm({ form, setForm, clientes, editando }: {
  form: FormValues
  setForm: React.Dispatch<React.SetStateAction<FormValues>>
  clientes: ClienteOpcao[]
  editando: boolean
}) {
  const set = (key: keyof FormValues, value: string) => setForm(prev => ({ ...prev, [key]: value }))
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      <label className="space-y-1 md:col-span-2">
        <span className="text-[12px] font-medium text-[#34495e]">Marca</span>
        <input value={form.titulo} onChange={e => set('titulo', e.target.value)} placeholder="Nome da marca" className="w-full px-3 py-2 rounded-lg border border-[#d8dee8] text-[13px]" />
      </label>
      <label className="space-y-1">
        <span className="text-[12px] font-medium text-[#34495e]">Número do processo (INPI)</span>
        <input value={form.numero_processo} onChange={e => set('numero_processo', e.target.value)} placeholder="9 dígitos" className="w-full px-3 py-2 rounded-lg border border-[#d8dee8] text-[13px]" />
      </label>
      <label className="space-y-1">
        <span className="text-[12px] font-medium text-[#34495e]">Cliente</span>
        <select value={form.cliente_id} onChange={e => set('cliente_id', e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#d8dee8] text-[13px] bg-white">
          <option value="">Selecione</option>
          {clientes.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
        </select>
      </label>
      <label className="space-y-1">
        <span className="text-[12px] font-medium text-[#34495e]">Natureza</span>
        <select value={form.natureza} onChange={e => set('natureza', e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#d8dee8] text-[13px] bg-white">
          <option value="">— Selecione —</option>
          <option value="Nominativa">Nominativa</option>
          <option value="Figurativa">Figurativa</option>
          <option value="Mista">Mista</option>
          <option value="Tridimensional">Tridimensional</option>
        </select>
      </label>
      <label className="space-y-1">
        <span className="text-[12px] font-medium text-[#34495e]">Classe (Nice)</span>
        <input value={form.classe_nice} onChange={e => set('classe_nice', e.target.value)} placeholder="Ex.: 35" className="w-full px-3 py-2 rounded-lg border border-[#d8dee8] text-[13px]" />
      </label>
      <label className="space-y-1">
        <span className="text-[12px] font-medium text-[#34495e]">Data de depósito</span>
        <input type="date" value={form.data_deposito} onChange={e => set('data_deposito', e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#d8dee8] text-[13px]" />
      </label>
      <label className="space-y-1">
        <span className="text-[12px] font-medium text-[#34495e]">Procurador no INPI</span>
        <input value={form.procurador} onChange={e => set('procurador', e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#d8dee8] text-[13px]" />
      </label>
      <label className="space-y-1 md:col-span-2">
        <span className="text-[12px] font-medium text-[#34495e]">Observações</span>
        <textarea value={form.observacoes} onChange={e => set('observacoes', e.target.value)} rows={3} className="w-full px-3 py-2 rounded-lg border border-[#d8dee8] text-[13px] resize-none" />
      </label>
      {editando && <label className="block space-y-1">
        <span className="text-[12px] font-medium text-[#34495e]">Situação do processo</span>
        <select value={form.status} onChange={e => setForm(prev => ({ ...prev, status: e.target.value as InpiStatus }))} className="w-full px-3 py-2 rounded-lg border border-[#d8dee8] text-[13px] bg-white">
          {Object.entries(INPI_STATUS_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
        <span className="block text-[11px] text-[#7a8899]">Corrija aqui se o processo está ativo mas aparece como extinto ou vencido.</span>
      </label>}
      {editando && <label className="block space-y-1">
        <span className="text-[12px] font-medium text-[#34495e]">Prorrogações (decênios) já concedidas</span>
        <input type="number" min={0} max={5} value={form.prorrogacoes} onChange={e => set('prorrogacoes', e.target.value)} className="w-28 px-3 py-2 rounded-lg border border-[#d8dee8] text-[13px]" />
        <span className="block text-[11px] text-[#7a8899]">0 = só o primeiro decênio. Cada prorrogação deferida soma mais 10 anos à vigência.</span>
      </label>}
    </div>
  )
}
