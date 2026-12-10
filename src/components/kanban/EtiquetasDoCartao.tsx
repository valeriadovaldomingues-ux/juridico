'use client'

import { useEffect, useState } from 'react'
import { Check, Pencil, Tag, Trash2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import {
  COR_PADRAO_ETIQUETA, LIMITE_NOME_ETIQUETA, PALETA_ETIQUETAS, podeMexerNaEtiqueta, type Etiqueta,
} from '@/lib/kanban/etiquetas'
import EtiquetaChip from './EtiquetaChip'

type EtiquetaDaEquipe = Etiqueta & { criado_por: string | null }
type Eu = { id: string; role: string }

interface Props {
  taskId:   string
  /** etiquetas que o cartão já tem */
  atuais:   Etiqueta[]
  /** avisa o quadro, para os cartões mostrarem a lista nova na hora */
  onChange: (etiquetas: Etiqueta[]) => void
}

const JSON_HEADERS = { 'Content-Type': 'application/json' }

async function chamar<T>(url: string, init?: RequestInit): Promise<{ ok: true; dados: T } | { ok: false; erro: string }> {
  try {
    const res = await fetch(url, init)
    const dados = await res.json().catch(() => ({}))
    return res.ok ? { ok: true, dados: dados as T } : { ok: false, erro: (dados as { error?: string }).error ?? 'Não foi possível concluir. Tente de novo.' }
  } catch {
    return { ok: false, erro: 'Sem conexão. Tente de novo.' }
  }
}

export default function EtiquetasDoCartao({ taskId, atuais, onChange }: Props) {
  const [catalogo, setCatalogo] = useState<EtiquetaDaEquipe[]>([])
  const [eu, setEu] = useState<Eu | null>(null)
  const [carregado, setCarregado] = useState(false)
  const [marcadas, setMarcadas] = useState<string[]>(atuais.map(e => e.id))
  const [aberto, setAberto] = useState(false)
  const [aviso, setAviso] = useState('')
  const [ocupado, setOcupado] = useState(false)
  // Formulário: criar (editando = null) ou mudar uma etiqueta existente.
  const [formAberto, setFormAberto] = useState(false)
  const [editando, setEditando] = useState<EtiquetaDaEquipe | null>(null)
  const [nome, setNome] = useState('')
  const [cor, setCor] = useState<string>(COR_PADRAO_ETIQUETA)

  useEffect(() => {
    let vivo = true
    chamar<{ etiquetas: EtiquetaDaEquipe[]; eu: Eu }>('/api/kanban-etiquetas').then(r => {
      if (!vivo) return
      if (r.ok) { setCatalogo(r.dados.etiquetas); setEu(r.dados.eu); setCarregado(true) } else setAviso(r.erro)
    })
    return () => { vivo = false }
  }, [])

  // Enquanto a lista da equipe não chega, mostra as que o cartão já trazia.
  const doCartao: Etiqueta[] = carregado ? catalogo.filter(e => marcadas.includes(e.id)) : atuais

  async function gravarConjunto(ids: string[]): Promise<boolean> {
    const r = await chamar<{ etiquetas: Etiqueta[] }>(`/api/kanban-tasks/${taskId}/etiquetas`, {
      method: 'PUT', headers: JSON_HEADERS, body: JSON.stringify({ etiqueta_ids: ids }),
    })
    if (!r.ok) { setAviso(r.erro); return false }
    setMarcadas(r.dados.etiquetas.map(e => e.id))
    onChange(r.dados.etiquetas)
    return true
  }

  async function alternar(id: string) {
    if (ocupado) return
    setOcupado(true); setAviso('')
    await gravarConjunto(marcadas.includes(id) ? marcadas.filter(x => x !== id) : [...marcadas, id])
    setOcupado(false)
  }

  function abrirForm(e: EtiquetaDaEquipe | null) {
    setEditando(e); setNome(e?.nome ?? ''); setCor(e?.cor ?? COR_PADRAO_ETIQUETA); setFormAberto(true); setAviso('')
  }

  async function salvarForm() {
    if (ocupado) return
    setOcupado(true); setAviso('')
    if (editando) {
      const r = await chamar<EtiquetaDaEquipe>(`/api/kanban-etiquetas/${editando.id}`, { method: 'PATCH', headers: JSON_HEADERS, body: JSON.stringify({ nome, cor }) })
      if (r.ok) {
        const nova = r.dados
        setCatalogo(c => c.map(e => (e.id === nova.id ? nova : e)))
        if (marcadas.includes(nova.id)) onChange(catalogo.map(e => (e.id === nova.id ? nova : e)).filter(e => marcadas.includes(e.id)))
        setFormAberto(false)
      } else setAviso(r.erro)
    } else {
      const r = await chamar<EtiquetaDaEquipe>('/api/kanban-etiquetas', { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify({ nome, cor }) })
      if (r.ok) {
        setCatalogo(c => [...c, r.dados])
        setFormAberto(false)
        await gravarConjunto([...marcadas, r.dados.id]) // a etiqueta nova já entra neste cartão
      } else setAviso(r.erro)
    }
    setOcupado(false)
  }

  async function apagar(e: EtiquetaDaEquipe) {
    const texto = e.nome ? `"${e.nome}"` : `de cor ${PALETA_ETIQUETAS.find(c => c.chave === e.cor)?.rotulo.toLowerCase() ?? ''}`
    if (!window.confirm(`Apagar a etiqueta ${texto}? Ela sai de TODOS os cartões que a usam. Os cartões continuam.`)) return
    setOcupado(true); setAviso('')
    const r = await chamar<{ ok: true }>(`/api/kanban-etiquetas/${e.id}`, { method: 'DELETE' })
    if (r.ok) {
      setCatalogo(c => c.filter(x => x.id !== e.id))
      if (marcadas.includes(e.id)) {
        const restantes = marcadas.filter(x => x !== e.id)
        setMarcadas(restantes)
        onChange(catalogo.filter(x => restantes.includes(x.id)))
      }
      setFormAberto(false)
    } else setAviso(r.erro)
    setOcupado(false)
  }

  return (
    <section aria-label="Etiquetas">
      <div className="flex items-center justify-between mb-2">
        <h3 className="flex items-center gap-2 text-[13px] font-bold text-[#172b4d]"><Tag size={15} /> Etiquetas</h3>
        <button type="button" onClick={() => setAberto(a => !a)} aria-expanded={aberto} className="text-[12px] font-medium text-[#44546f] border border-[#d5d9e0] rounded-lg px-2.5 py-1.5 hover:bg-[#f9fafb]">
          {aberto ? 'Fechar' : 'Escolher'}
        </button>
      </div>

      {doCartao.length === 0
        ? <p className="text-[12px] text-[#9ca3af]">Nenhuma etiqueta.</p>
        : <div className="flex flex-wrap gap-1.5">{doCartao.map(e => <EtiquetaChip key={e.id} nome={e.nome} cor={e.cor} className="!text-[11px] !px-2 !py-1" />)}</div>}

      {aviso && <p role="alert" className="mt-2 text-[12px] text-red-600">{aviso}</p>}

      {aberto && (
        <div className="mt-3 rounded-xl border border-[#e2e5ea] bg-[#f9fafb] p-3 space-y-2">
          {catalogo.length === 0 && !formAberto && <p className="text-[12px] text-[#9ca3af]">Ainda não há etiquetas. Crie a primeira abaixo.</p>}

          <ul className="space-y-1.5">
            {catalogo.map(e => {
              const ligada = marcadas.includes(e.id)
              const podeMexer = !!eu && podeMexerNaEtiqueta(e, eu)
              return (
                <li key={e.id} className="flex items-center gap-1.5">
                  <button
                    type="button" onClick={() => alternar(e.id)} disabled={ocupado} aria-pressed={ligada}
                    aria-label={`${ligada ? 'Tirar' : 'Pôr'} a etiqueta ${e.nome || PALETA_ETIQUETAS.find(c => c.chave === e.cor)?.rotulo}`}
                    className="flex flex-1 min-w-0 items-center gap-2 rounded-lg px-1 py-0.5 hover:bg-white disabled:opacity-60"
                  >
                    <span className={cn('flex h-5 w-5 shrink-0 items-center justify-center rounded border', ligada ? 'border-[#145A5B] bg-[#145A5B] text-white' : 'border-[#c5cdd8] bg-white')}>
                      {ligada && <Check size={12} />}
                    </span>
                    <EtiquetaChip nome={e.nome} cor={e.cor} className="!text-[12px] !px-2 !py-1.5 flex-1 justify-start !h-auto !w-auto min-w-[3rem]" />
                  </button>
                  {podeMexer && (
                    <>
                      <button type="button" onClick={() => abrirForm(e)} aria-label="Mudar esta etiqueta" title="Mudar nome ou cor" className="text-[#9ca3af] hover:text-[#374151]"><Pencil size={13} /></button>
                      <button type="button" onClick={() => apagar(e)} aria-label="Apagar esta etiqueta" title="Apagar de todos os cartões" className="text-[#9ca3af] hover:text-red-600"><Trash2 size={13} /></button>
                    </>
                  )}
                </li>
              )
            })}
          </ul>

          {!formAberto ? (
            <button type="button" onClick={() => abrirForm(null)} className="w-full text-[12px] font-medium text-[#44546f] border border-dashed border-[#c5cdd8] rounded-lg px-2.5 py-1.5 hover:bg-white">
              + Criar uma etiqueta nova
            </button>
          ) : (
            <div className="rounded-lg border border-[#e2e5ea] bg-white p-2.5 space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[#7a8899]">{editando ? 'Mudar etiqueta' : 'Nova etiqueta'}</p>
              <input
                value={nome} onChange={e => setNome(e.target.value)} maxLength={LIMITE_NOME_ETIQUETA}
                placeholder="Nome (opcional)" aria-label="Nome da etiqueta"
                onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); void salvarForm() } }}
                className="w-full px-2.5 py-2 text-[13px] bg-[#f9fafb] border border-[#e5e7eb] rounded-lg outline-none focus:bg-white focus:border-[#145A5B]"
              />
              <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Cor da etiqueta">
                {PALETA_ETIQUETAS.map(c => (
                  <button
                    key={c.chave} type="button" role="radio" aria-checked={cor === c.chave} aria-label={c.rotulo} title={c.rotulo}
                    onClick={() => setCor(c.chave)}
                    className={cn('flex h-7 w-9 items-center justify-center rounded-md', c.classes, cor === c.chave && 'ring-2 ring-offset-1 ring-[#172b4d]')}
                  >
                    {cor === c.chave && <Check size={13} />}
                  </button>
                ))}
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-[#9ca3af]">Prévia: <EtiquetaChip nome={nome.trim()} cor={cor} className="ml-1 align-middle" /></span>
                <span className="flex items-center gap-2">
                  <button type="button" onClick={() => setFormAberto(false)} className="text-[12px] font-medium text-[#44546f] hover:underline">Cancelar</button>
                  <button type="button" onClick={() => void salvarForm()} disabled={ocupado} className="rounded-lg bg-[#0F3D3E] px-3 py-1.5 text-[12px] font-semibold text-white hover:bg-[#145A5B] disabled:opacity-50">
                    {editando ? 'Salvar' : 'Criar'}
                  </button>
                </span>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  )
}
