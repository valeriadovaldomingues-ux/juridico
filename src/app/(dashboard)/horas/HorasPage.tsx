'use client'

import { useState } from 'react'
import { Clock3, Download, Loader2, Pencil, Plus, Search, Trash2 } from 'lucide-react'
import RegistrarHorasModal from '@/components/horas/RegistrarHorasModal'
import EditarHorasModal from '@/components/horas/EditarHorasModal'
import SearchableCombobox from '@/components/ui/SearchableCombobox'
import { fetchClienteOptions } from '@/lib/search/remote'
import { formatDurationMinutes } from '@/lib/agenda-time-entries'
import type { LinhaHoras, RelatorioHoras } from '@/lib/relatorio-horas/dados'

function primeiroDiaDoMes() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`
}
function hoje() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export default function HorasPage({ podeRegistrar = true, podeValor = false }: { podeRegistrar?: boolean; podeValor?: boolean }) {
  const [registrando, setRegistrando] = useState(false)
  const [editando, setEditando] = useState<LinhaHoras | null>(null)
  const [aviso, setAviso] = useState('')
  const [clienteId, setClienteId] = useState('')
  const [de, setDe] = useState(primeiroDiaDoMes())
  const [ate, setAte] = useState(hoje())
  const [rel, setRel] = useState<RelatorioHoras | null>(null)
  const [interessado, setInteressado] = useState(true)
  const [carregando, setCarregando] = useState(false)
  const [erro, setErro] = useState('')

  const query = () => new URLSearchParams({ cliente_id: clienteId, de, ate, interessado: interessado ? '1' : '0' }).toString()

  async function buscar() {
    if (!clienteId) { setErro('Escolha o cliente.'); return }
    setCarregando(true); setErro('')
    const res = await fetch(`/api/horas?${query()}`)
    setCarregando(false)
    if (!res.ok) { setErro((await res.json().catch(() => ({}))).error ?? 'Não foi possível buscar as horas.'); return }
    setRel(await res.json())
  }

  async function apagar(l: LinhaHoras) {
    if (!confirm(`Apagar este lançamento de horas?\n${l.data} · ${l.atividade} · ${formatDurationMinutes(l.minutos)}\nEle sai do relatório.`)) return
    setErro(''); setAviso('')
    const res = await fetch(`/api/agenda-time-entries/${l.id}`, { method: 'DELETE' })
    if (!res.ok) { setErro((await res.json().catch(() => ({}))).error ?? 'Não foi possível apagar.'); return }
    setAviso('Lançamento apagado.')
    buscar()
  }

  async function baixarPdf() {
    const res = await fetch(`/api/horas/pdf?${query()}`)
    if (!res.ok) { setErro((await res.json().catch(() => ({}))).error ?? 'Não foi possível gerar o PDF.'); return }
    const blob = await res.blob()
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = res.headers.get('content-disposition')?.match(/filename="(.+)"/)?.[1] ?? 'relatorio-horas.pdf'
    document.body.appendChild(a); a.click(); document.body.removeChild(a)
    URL.revokeObjectURL(url)
  }

  const inputCls = 'w-full px-3 py-2 text-[13px] bg-white border border-[var(--color-border)] rounded-xl outline-none focus:border-[var(--color-copper)] text-[var(--color-ink)]'
  const labelCls = 'block text-[11px] font-semibold text-[var(--color-ink-3)] uppercase tracking-wider mb-1.5'

  return (
    <div className="space-y-6">
      {registrando && (
        <RegistrarHorasModal
          podeValor={podeValor}
          onClose={() => setRegistrando(false)}
          onSalvo={e => { setRegistrando(false); setAviso(`Horas registradas${e.cliente?.nome ? ` para ${e.cliente.nome}` : ''}. Gere o relatório do cliente para ver.`); if (e.cliente_id && e.cliente_id === clienteId) buscar() }}
        />
      )}
      {editando && rel && (
        <EditarHorasModal
          linha={editando}
          cliente={editando.clienteAtendido ?? rel.cliente}
          onClose={() => setEditando(null)}
          onSalvo={() => { setEditando(null); setAviso('Lançamento atualizado.'); buscar() }}
        />
      )}
      <div className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] px-5 py-5 sm:px-7 sm:py-6 shadow-[0_18px_48px_rgba(13,34,53,0.06)]">
        <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-[var(--color-copper)] mb-2">Relatórios</p>
        <h1 className="font-brand text-[34px] font-semibold text-[var(--color-ink)] tracking-tight leading-none flex items-center gap-2">
          <Clock3 size={26} className="text-[var(--color-copper)]" /> Horas por cliente
        </h1>
        {podeRegistrar && (
          <button onClick={() => { setAviso(''); setRegistrando(true) }} className="mt-4 inline-flex items-center gap-2 px-4 py-2.5 text-[13px] font-semibold text-white bg-[#1D5F60] hover:bg-[#27777A] rounded-xl">
            <Plus size={14} /> Registrar horas
          </button>
        )}
        {aviso && <p className="mt-3 text-[12px] text-emerald-700 bg-emerald-50 px-3 py-2 rounded-lg inline-block">{aviso}</p>}
        <p className="text-[13px] text-[var(--color-ink-3)] mt-2">
          As horas lançadas nos andamentos e na agenda, por cliente e período. O PDF mostra só as horas, para entregar ao cliente.
        </p>
      </div>

      <div className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-5 grid grid-cols-1 md:grid-cols-[1fr_160px_160px_auto] gap-4 items-end">
        <div>
          <label className={labelCls}>Cliente</label>
          <SearchableCombobox
            value={clienteId}
            onChange={v => { setClienteId(v); setRel(null) }}
            loadOptions={async q => fetchClienteOptions(q, 10)}
            placeholder="Buscar cliente…"
            searchPlaceholder="Buscar por nome ou CNPJ/CPF"
            helperText="Digite ao menos 2 caracteres."
            emptyText="Digite para buscar clientes."
            noResultsText="Nenhum resultado encontrado."
          />
        </div>
        <div><label className={labelCls}>De</label><input type="date" value={de} onChange={e => setDe(e.target.value)} className={inputCls} /></div>
        <div><label className={labelCls}>Até</label><input type="date" value={ate} onChange={e => setAte(e.target.value)} className={inputCls} /></div>
        <button onClick={buscar} disabled={carregando} className="flex items-center justify-center gap-2 px-5 py-2.5 text-[13px] font-semibold text-white bg-[var(--color-sidebar)] hover:bg-[var(--color-petrol)] rounded-xl disabled:opacity-60">
          {carregando ? <Loader2 size={14} className="animate-spin" /> : <Search size={14} />} Buscar
        </button>
      </div>

      <label className="flex items-center gap-2 text-[13px] text-[var(--color-ink-2)]">
        <input type="checkbox" checked={interessado} onChange={e => { setInteressado(e.target.checked); setRel(null) }} />
        Incluir processos em que o cliente aparece como interessado
      </label>

      {erro && <p className="text-[13px] text-red-600 bg-red-50 px-4 py-3 rounded-xl">{erro}</p>}

      {rel && (
        <div className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] overflow-hidden">
          <div className="flex items-center justify-between gap-3 flex-wrap px-5 py-4 border-b border-[var(--color-border)]">
            <div>
              <p className="text-[15px] font-semibold text-[var(--color-ink)]">{rel.cliente}</p>
              <p className="text-[12px] text-[var(--color-ink-3)]">
                {rel.linhas.length} lançamento{rel.linhas.length !== 1 ? 's' : ''} · <strong className="text-[var(--color-ink)]">{formatDurationMinutes(rel.totalMinutos)}</strong> no período
              </p>
            </div>
            <button onClick={baixarPdf} disabled={rel.linhas.length === 0} className="flex items-center gap-2 px-4 py-2.5 text-[13px] font-semibold text-white bg-[#1D5F60] hover:bg-[#27777A] rounded-xl disabled:opacity-50">
              <Download size={14} /> Gerar PDF para o cliente
            </button>
          </div>

          {rel.repetidas > 0 && (
            <p className="px-5 py-3 text-[12px] text-amber-800 bg-amber-50">
              {rel.repetidas} hora{rel.repetidas !== 1 ? 's parecem lançadas' : ' parece lançada'} duas vezes (marcadas como “repetida?”). Confira e apague ou ajuste antes de gerar o PDF.
            </p>
          )}

          {rel.linhas.length === 0 ? (
            <p className="px-5 py-10 text-center text-[13px] text-[var(--color-ink-3)]">Nenhuma hora lançada para este cliente no período.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-[13px]">
                <thead>
                  <tr className="text-left text-[11px] uppercase tracking-wider text-[var(--color-ink-3)] border-b border-[var(--color-border)]">
                    <th className="px-5 py-2.5 font-semibold">Data</th><th className="px-3 py-2.5 font-semibold">Processo</th>
                    <th className="px-3 py-2.5 font-semibold">Atividade</th><th className="px-3 py-2.5 font-semibold">Quem fez</th>
                    <th className="px-5 py-2.5 font-semibold text-right">Tempo</th>
                    <th className="px-3 py-2.5 font-semibold"><span className="sr-only">Editar ou apagar</span></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--color-border)]">
                  {rel.linhas.map(l => (
                    <tr key={l.id}>
                      <td className="px-5 py-2.5 whitespace-nowrap">{l.data}</td>
                      <td className="px-3 py-2.5 font-mono text-[12px] text-[var(--color-ink-2)]">{l.processo ?? '—'}</td>
                      <td className="px-3 py-2.5">
                        {l.atividade}
                        {l.clienteAtendido && <span className="block text-[11px] text-[var(--color-ink-3)]">Empresa: {l.clienteAtendido}</span>}
                        {l.repetida && <span className="ml-1 text-[11px] font-semibold text-amber-700">repetida?</span>}
                      </td>
                      <td className="px-3 py-2.5 text-[var(--color-ink-2)]">{l.responsavel}</td>
                      <td className="px-5 py-2.5 text-right tabular-nums">{formatDurationMinutes(l.minutos)}</td>
                      <td className="px-3 py-2.5 text-right whitespace-nowrap">
                        {podeRegistrar && (
                          <button onClick={() => { setAviso(''); setEditando(l) }} title="Editar este lançamento" aria-label="Editar este lançamento"
                            className="p-1.5 rounded-lg text-[var(--color-ink-3)] hover:text-[var(--color-ink)] hover:bg-[var(--color-surface-warm)]">
                            <Pencil size={14} />
                          </button>
                        )}
                        <button onClick={() => apagar(l)} title="Apagar este lançamento" aria-label="Apagar este lançamento"
                          className="p-1.5 rounded-lg text-[var(--color-ink-3)] hover:text-red-600 hover:bg-red-50">
                          <Trash2 size={14} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {rel.porResponsavel.length > 1 && (
            <div className="px-5 py-3 border-t border-[var(--color-border)] text-[12px] text-[var(--color-ink-2)] flex gap-x-5 gap-y-1 flex-wrap">
              {rel.porResponsavel.map(p => <span key={p.nome}>{p.nome}: <strong>{formatDurationMinutes(p.minutos)}</strong></span>)}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
