'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Clock, Loader2, MessagesSquare, Mail, Paperclip, Plus, Search, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import SearchableCombobox from '@/components/ui/SearchableCombobox'
import { fetchClienteOptions } from '@/lib/search/remote'
import { MAX_AREA, MAX_DESCRICAO, MAX_TITULO, ROTULO_STATUS, formatarTempo, type ConsultoriaResumo, type StatusConsultoria } from '@/lib/consultorias/tipos'

type Pessoa = { id: string; nome: string }

export const COR_STATUS: Record<StatusConsultoria, string> = {
  em_andamento:       'bg-sky-50 text-sky-700',
  aguardando_cliente: 'bg-amber-50 text-amber-700',
  concluida:          'bg-emerald-50 text-emerald-700',
  arquivada:          'bg-zinc-100 text-zinc-600',
}

const dataBR = (iso: string) => iso.slice(0, 10).split('-').reverse().join('/')
const semAcento = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
const hojeISO = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' })

type Filtro = 'abertas' | StatusConsultoria | 'todas'

export default function ConsultoriasPage({ consultorias, equipe }: { consultorias: ConsultoriaResumo[]; equipe: Pessoa[] }) {
  const [filtro, setFiltro] = useState<Filtro>('abertas')
  const [busca, setBusca] = useState('')
  const [nova, setNova] = useState(false)

  const visiveis = useMemo(() => {
    const q = semAcento(busca.trim())
    return consultorias.filter(c => {
      if (filtro === 'abertas' && !['em_andamento', 'aguardando_cliente'].includes(c.status)) return false
      if (filtro !== 'abertas' && filtro !== 'todas' && c.status !== filtro) return false
      if (!q) return true
      return semAcento([c.titulo, c.cliente_nome, c.area, c.responsavel_nome].filter(Boolean).join(' ')).includes(q)
    })
  }, [consultorias, filtro, busca])

  const contagem = (f: Filtro) => consultorias.filter(c => (f === 'abertas' ? ['em_andamento', 'aguardando_cliente'].includes(c.status) : f === 'todas' ? true : c.status === f)).length
  const abas: Array<{ id: Filtro; rotulo: string }> = [
    { id: 'abertas', rotulo: 'Abertas' }, { id: 'concluida', rotulo: 'Concluídas' }, { id: 'arquivada', rotulo: 'Arquivadas' }, { id: 'todas', rotulo: 'Todas' },
  ]

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4 flex-wrap rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] px-5 py-5 sm:px-7 sm:py-6 shadow-[0_18px_48px_rgba(13,34,53,0.06)]">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-[var(--color-copper)] mb-2">Gestão interna</p>
          <h1 className="font-brand text-[34px] font-semibold text-[var(--color-ink)] tracking-tight leading-none flex items-center gap-2">
            <MessagesSquare size={26} className="text-[var(--color-copper)]" /> Consultorias
          </h1>
          <p className="text-[13px] text-[var(--color-ink-3)] mt-2 max-w-2xl">
            Cada consultoria guarda o pedido, os e-mails recebidos, as respostas que demos e os arquivos, separados por cliente. O tempo gasto continua sendo lançado em Horas.
          </p>
        </div>
        <button onClick={() => setNova(true)} className="flex items-center gap-2 px-4 py-3 bg-[var(--color-sidebar)] hover:bg-[var(--color-petrol)] text-white text-[13px] font-semibold rounded-xl">
          <Plus size={15} /> Nova consultoria
        </button>
      </div>

      <div className="flex items-center gap-3 flex-wrap">
        <div role="tablist" aria-label="Situação" className="flex gap-1 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-1">
          {abas.map(a => (
            <button key={a.id} role="tab" aria-selected={filtro === a.id} onClick={() => setFiltro(a.id)}
              className={cn('px-3 py-1.5 rounded-lg text-[12px] font-semibold', filtro === a.id ? 'bg-[var(--color-sidebar)] text-white' : 'text-[var(--color-ink-3)] hover:bg-[var(--color-surface-warm)]')}>
              {a.rotulo} <span className="opacity-70">{contagem(a.id)}</span>
            </button>
          ))}
        </div>
        <label className="relative flex-1 min-w-[220px] max-w-md">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--color-ink-3)]" />
          <input value={busca} onChange={e => setBusca(e.target.value)} placeholder="Buscar por cliente, assunto, área ou responsável"
            aria-label="Buscar consultorias"
            className="w-full pl-9 pr-3 py-2.5 text-[13px] bg-white border border-[var(--color-border)] rounded-xl outline-none focus:border-[var(--color-petrol)]" />
        </label>
      </div>

      {visiveis.length === 0 ? (
        <p className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] px-5 py-12 text-center text-[13px] text-[var(--color-ink-3)]">
          {consultorias.length === 0 ? 'Nenhuma consultoria lançada ainda. Clique em "Nova consultoria" para começar.' : 'Nenhuma consultoria encontrada com esse filtro.'}
        </p>
      ) : (
        <ul className="space-y-2.5">
          {visiveis.map(c => (
            <li key={c.id}>
              <Link href={`/consultorias/${c.id}`} className="block rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] px-5 py-4 hover:bg-[var(--color-surface-warm)]/50 transition-colors">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[14px] font-semibold text-[var(--color-ink)] leading-snug">{c.titulo}</p>
                    <p className="text-[12px] text-[var(--color-ink-3)] mt-0.5">
                      {[c.cliente_nome ?? 'Cliente removido', c.area, c.responsavel_nome ? `Resp.: ${c.responsavel_nome}` : 'Sem responsável', `pedido em ${dataBR(c.data_pedido)}`].filter(Boolean).join(' · ')}
                    </p>
                  </div>
                  <span className={cn('shrink-0 text-[10px] font-semibold px-2 py-1 rounded-full', COR_STATUS[c.status])}>{ROTULO_STATUS[c.status]}</span>
                </div>
                <p className="mt-2 flex items-center gap-4 text-[11px] text-[var(--color-ink-3)]">
                  <span className="flex items-center gap-1"><Mail size={12} /> {c.registros} {c.registros === 1 ? 'registro' : 'registros'}</span>
                  <span className="flex items-center gap-1"><Paperclip size={12} /> {c.anexos} {c.anexos === 1 ? 'arquivo' : 'arquivos'}</span>
                  <span className="flex items-center gap-1"><Clock size={12} /> {c.minutos > 0 ? formatarTempo(c.minutos) : 'sem horas'}</span>
                  <span>mexida em {dataBR(c.atualizado_em)}</span>
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}

      {nova && <NovaConsultoria equipe={equipe} onFechar={() => setNova(false)} />}
    </div>
  )
}

function NovaConsultoria({ equipe, onFechar }: { equipe: Pessoa[]; onFechar: () => void }) {
  const router = useRouter()
  const [titulo, setTitulo] = useState('')
  const [clienteId, setClienteId] = useState('')
  const [area, setArea] = useState('')
  const [descricao, setDescricao] = useState('')
  const [responsavel, setResponsavel] = useState('')
  const [dataPedido, setDataPedido] = useState(hojeISO())
  const [salvando, setSalvando] = useState(false)
  const [aviso, setAviso] = useState('')

  async function salvar() {
    if (salvando) return
    setAviso('')
    if (!clienteId) { setAviso('Escolha o cliente.'); return }
    if (!titulo.trim()) { setAviso('Escreva o assunto da consultoria.'); return }
    setSalvando(true)
    try {
      const r = await fetch('/api/consultorias', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ titulo, cliente_id: clienteId, area, descricao, responsavel_id: responsavel || null, data_pedido: dataPedido }),
      })
      const j = await r.json().catch(() => ({})) as { id?: string; error?: string }
      if (!r.ok || !j.id) { setAviso(j.error ?? 'Não foi possível salvar. Tente de novo.'); return }
      router.push(`/consultorias/${j.id}`)
    } catch {
      setAviso('Sem conexão. Tente de novo.')
    } finally { setSalvando(false) }
  }

  const campo = 'w-full px-3 py-2.5 text-[13px] bg-white border border-[var(--color-border)] rounded-xl outline-none focus:border-[var(--color-petrol)]'
  const rotulo = 'block mb-1 text-[12px] font-semibold text-[var(--color-ink)]'
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-label="Nova consultoria">
      <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-[18px] font-semibold text-[var(--color-ink)]">Nova consultoria</h2>
          <button onClick={onFechar} aria-label="Fechar" className="p-1.5 rounded-lg text-[var(--color-ink-3)] hover:bg-[var(--color-surface-warm)]"><X size={16} /></button>
        </div>

        <div>
          <label className={rotulo}>Cliente</label>
          <SearchableCombobox
            value={clienteId} onChange={v => setClienteId(v)} loadOptions={async q => fetchClienteOptions(q, 10)}
            placeholder="Buscar cliente…" searchPlaceholder="Buscar por nome, CPF/CNPJ, telefone ou e-mail"
            helperText="Digite ao menos 2 caracteres." emptyText="Digite para buscar clientes." noResultsText="Nenhum cliente encontrado."
          />
        </div>
        <div>
          <label className={rotulo} htmlFor="cons-titulo">Assunto</label>
          <input id="cons-titulo" value={titulo} onChange={e => setTitulo(e.target.value)} maxLength={MAX_TITULO} placeholder="Ex.: Rescisão de contrato de representação" className={campo} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={rotulo} htmlFor="cons-area">Área (opcional)</label>
            <input id="cons-area" value={area} onChange={e => setArea(e.target.value)} maxLength={MAX_AREA} placeholder="Ex.: Trabalhista" className={campo} />
          </div>
          <div>
            <label className={rotulo} htmlFor="cons-data">Data do pedido</label>
            <input id="cons-data" type="date" value={dataPedido} onChange={e => setDataPedido(e.target.value)} className={campo} />
          </div>
        </div>
        <div>
          <label className={rotulo} htmlFor="cons-resp">Responsável (opcional)</label>
          <select id="cons-resp" value={responsavel} onChange={e => setResponsavel(e.target.value)} className={campo}>
            <option value="">Sem responsável</option>
            {equipe.map(p => <option key={p.id} value={p.id}>{p.nome}</option>)}
          </select>
        </div>
        <div>
          <label className={rotulo} htmlFor="cons-desc">O que o cliente pediu (opcional)</label>
          <textarea id="cons-desc" value={descricao} onChange={e => setDescricao(e.target.value)} maxLength={MAX_DESCRICAO} rows={4} className={campo} />
        </div>

        {aviso && <p role="alert" className="text-[12px] text-red-600">{aviso}</p>}
        <div className="flex justify-end gap-2">
          <button onClick={onFechar} className="px-4 py-2.5 text-[13px] font-semibold text-[var(--color-ink-3)] hover:underline">Cancelar</button>
          <button onClick={() => void salvar()} disabled={salvando} className="flex items-center gap-2 px-4 py-2.5 bg-[var(--color-sidebar)] hover:bg-[var(--color-petrol)] text-white text-[13px] font-semibold rounded-xl disabled:opacity-50">
            {salvando && <Loader2 size={14} className="animate-spin" />} Criar consultoria
          </button>
        </div>
      </div>
    </div>
  )
}
