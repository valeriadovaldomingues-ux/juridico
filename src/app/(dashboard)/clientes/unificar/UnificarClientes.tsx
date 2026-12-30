'use client'

import { useCallback, useEffect, useState } from 'react'
import ClienteBuscaInput from '@/components/relatorios/ClienteBuscaInput'
import type { ClienteBuscaResult } from '@/app/api/clientes/busca/route'
import { ROTULO_TABELA, type ItemHistorico, type Previa } from '@/lib/clientes/unificacao'
import ResumoUnificacao from './ResumoUnificacao'

const BOTAO = 'px-4 py-2.5 rounded-xl text-[13px] font-semibold disabled:opacity-40'
const PRINCIPAL = `${BOTAO} bg-[var(--color-sidebar)] text-white`
const SECUNDARIO = `${BOTAO} border border-[var(--color-border)] bg-white text-[var(--color-ink)]`

async function chamar<T>(url: string, corpo?: unknown): Promise<T> {
  const res = await fetch(url, corpo ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corpo) } : undefined)
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(json.error ?? 'Não foi possível concluir.')
  return json as T
}

export default function UnificarClientes() {
  const [fica, setFica] = useState<ClienteBuscaResult | null>(null)
  const [sai, setSai] = useState<ClienteBuscaResult | null>(null)
  const [previa, setPrevia] = useState<Previa | null>(null)
  const [escolhas, setEscolhas] = useState<Record<string, 'fica' | 'sai'>>({})
  const [confirmo, setConfirmo] = useState(false)
  const [ultimoPasso, setUltimoPasso] = useState(false)
  const [ocupado, setOcupado] = useState(false)
  const [mensagem, setMensagem] = useState('')
  const [falha, setFalha] = useState('')
  const [historico, setHistorico] = useState<ItemHistorico[]>([])
  const [desfazendo, setDesfazendo] = useState<string | null>(null)

  const carregarHistorico = useCallback(() => {
    chamar<{ historico: ItemHistorico[] }>('/api/clientes/unificar').then(r => setHistorico(r.historico)).catch(e => setFalha(e.message))
  }, [])
  useEffect(carregarHistorico, [carregarHistorico])

  // Cada vez que a dupla muda, confere de novo (nada é gravado nesta etapa).
  useEffect(() => {
    setPrevia(null); setEscolhas({}); setConfirmo(false); setUltimoPasso(false)
    if (!fica || !sai) return
    setFalha(''); setMensagem('')
    let atual = true
    chamar<{ previa: Previa }>(`/api/clientes/unificar?fica=${fica.id}&sai=${sai.id}`)
      .then(r => { if (atual) setPrevia(r.previa) })
      .catch(e => { if (atual) setFalha(e.message) })
    return () => { atual = false }
  }, [fica, sai])

  const pronto = previa && previa.bloqueios.length === 0 && confirmo && previa.divergencias.every(d => escolhas[d.campo])

  async function unificar() {
    if (!previa) return
    setOcupado(true); setFalha('')
    try {
      await chamar('/api/clientes/unificar', { fica: previa.fica.id, sai: previa.sai.id, escolhas, codigo: previa.codigo, confirmo })
      setMensagem(`Pronto: "${previa.sai.nome}" foi unido a "${previa.fica.nome}".`)
      setFica(null); setSai(null)
      carregarHistorico()
    } catch (e) {
      setFalha((e as Error).message)
      setUltimoPasso(false)
    } finally {
      setOcupado(false)
    }
  }

  async function desfazer(id: string) {
    setOcupado(true); setFalha(''); setMensagem('')
    try {
      const r = await chamar<{ nao_voltaram: number; campos_mantidos: string[] }>('/api/clientes/unificar/desfazer', { id })
      setMensagem('Unificação desfeita.'
        + (r.nao_voltaram ? ` ${r.nao_voltaram} registro(s) foram alterados depois e não voltaram: confira.` : '')
        + (r.campos_mantidos.length ? ' Alguns dados editados depois foram mantidos como estão.' : ''))
      setDesfazendo(null)
      carregarHistorico()
    } catch (e) {
      setFalha((e as Error).message)
    } finally {
      setOcupado(false)
    }
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <p className="text-[12px] font-semibold mb-1">Cadastro que fica</p>
          <ClienteBuscaInput selected={fica} onSelect={setFica} onClear={() => setFica(null)} />
        </div>
        <div>
          <p className="text-[12px] font-semibold mb-1">Cadastro que sai</p>
          <ClienteBuscaInput selected={sai} onSelect={setSai} onClear={() => setSai(null)} />
        </div>
      </div>
      {fica && sai && <button className={SECUNDARIO} onClick={() => { setFica(sai); setSai(fica) }}>Trocar a ordem</button>}

      {falha && <p className="rounded-xl border border-red-200 bg-red-50 p-3 text-[13px] text-red-800">{falha}</p>}
      {mensagem && <p className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-[13px] text-emerald-900">{mensagem}</p>}
      {fica && sai && !previa && !falha && <p className="text-[13px] text-[var(--color-ink-3)]">Conferindo…</p>}

      {previa && (
        <>
          <ResumoUnificacao previa={previa} escolhas={escolhas} onEscolher={(c, l) => setEscolhas(e => ({ ...e, [c]: l }))} />
          {previa.bloqueios.length === 0 && (
            <div className="space-y-3">
              <label className="flex items-center gap-2 text-[13px] font-semibold">
                <input type="checkbox" checked={confirmo} onChange={e => { setConfirmo(e.target.checked); setUltimoPasso(false) }} />
                Confirmo que é o mesmo cliente
              </label>
              {ultimoPasso ? (
                <div className="flex gap-2 flex-wrap">
                  <button className={PRINCIPAL} disabled={!pronto || ocupado} onClick={unificar}>{ocupado ? 'Unificando…' : 'Sim, unificar agora'}</button>
                  <button className={SECUNDARIO} disabled={ocupado} onClick={() => setUltimoPasso(false)}>Cancelar</button>
                </div>
              ) : (
                <button className={PRINCIPAL} disabled={!pronto} onClick={() => setUltimoPasso(true)}>Unificar</button>
              )}
            </div>
          )}
        </>
      )}

      {historico.length > 0 && (
        <div className="pt-4 space-y-2">
          <h2 className="text-[15px] font-semibold">Unificações feitas</h2>
          {historico.map(h => (
            <div key={h.id} className="rounded-xl border border-[var(--color-border)] bg-white p-3 text-[13px]">
              <p><strong>{h.sai}</strong> foi unido a <strong>{h.fica}</strong></p>
              <p className="text-[var(--color-ink-3)]">
                {new Date(h.feito_em).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })} · {h.por}
                {Object.entries(h.movidos).map(([t, n]) => ` · ${ROTULO_TABELA[t] ?? t}: ${n}`)}
              </p>
              {h.desfeito_em ? <p className="text-[var(--color-ink-3)]">Desfeita</p> : desfazendo === h.id ? (
                <div className="flex gap-2 mt-2">
                  <button className={PRINCIPAL} disabled={ocupado} onClick={() => desfazer(h.id)}>Sim, desfazer</button>
                  <button className={SECUNDARIO} disabled={ocupado} onClick={() => setDesfazendo(null)}>Cancelar</button>
                </div>
              ) : <button className="mt-1 underline text-[var(--color-petrol)]" onClick={() => setDesfazendo(h.id)}>Desfazer</button>}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
