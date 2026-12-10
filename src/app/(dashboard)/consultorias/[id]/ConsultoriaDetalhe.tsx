'use client'

import { useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowLeft, Check, ChevronDown, Copy, Download, Loader2, Mail, Paperclip, Pencil, Reply, StickyNote, Trash2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import { createClient } from '@/lib/supabase/client'
import SearchableCombobox from '@/components/ui/SearchableCombobox'
import { fetchClienteOptions } from '@/lib/search/remote'
import {
  CATEGORIAS_ANEXO, MAX_ASSUNTO, MAX_BYTES, MAX_DESCRICAO, MAX_TEXTO, MAX_TITULO, ROTULO_ANEXO, ROTULO_REGISTRO, ROTULO_STATUS,
  STATUS_CONSULTORIA, TIPOS_REGISTRO, podeApagarConsultoria, podeApagarItem,
  type AnexoConsultoria, type CategoriaAnexo, type ConsultoriaCompleta, type RegistroConsultoria, type StatusConsultoria, type TipoRegistro,
} from '@/lib/consultorias/tipos'
import { COR_STATUS } from '../ConsultoriasPage'

type Pessoa = { id: string; nome: string }
type Eu = { id: string; role: string }

const dataBR = (iso: string) => iso.slice(0, 10).split('-').reverse().join('/')
const quando = (iso: string) => new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' })
const hojeISO = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' })
const tamanhoLegivel = (b: number | null) => (b == null ? '' : b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1024 / 1024).toFixed(1).replace('.', ',')} MB`)
const mensagem = async (r: Response) => ((await r.json().catch(() => null)) as { error?: string } | null)?.error ?? 'Não foi possível concluir. Tente de novo.'

const ICONE_REGISTRO: Record<TipoRegistro, typeof Mail> = { email_recebido: Mail, resposta_enviada: Reply, nota: StickyNote }
const COR_REGISTRO: Record<TipoRegistro, string> = {
  email_recebido:   'bg-sky-50 text-sky-700 border-sky-100',
  resposta_enviada: 'bg-emerald-50 text-emerald-700 border-emerald-100',
  nota:             'bg-amber-50 text-amber-700 border-amber-100',
}

const campo = 'w-full px-3 py-2.5 text-[13px] bg-white border border-[var(--color-border)] rounded-xl outline-none focus:border-[var(--color-petrol)]'
const cartao = 'rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-5'

export default function ConsultoriaDetalhe({ consultoria: c, equipe, eu }: { consultoria: ConsultoriaCompleta; equipe: Pessoa[]; eu: Eu }) {
  const router = useRouter()
  const [aviso, setAviso] = useState('')
  const [editandoCliente, setEditandoCliente] = useState(false)
  const [editandoTexto, setEditandoTexto] = useState(false)

  async function mudar(dados: Record<string, unknown>) {
    setAviso('')
    const r = await fetch(`/api/consultorias/${c.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(dados) }).catch(() => null)
    if (!r?.ok) { setAviso(r ? await mensagem(r) : 'Sem conexão. Tente de novo.'); return false }
    router.refresh()
    return true
  }

  async function apagarTudo() {
    if (!window.confirm(`Apagar a consultoria "${c.titulo}" com TODOS os registros e arquivos?\n\nIsso é definitivo e não dá para desfazer. Para só tirar da lista, use "Arquivada".`)) return
    const r = await fetch(`/api/consultorias/${c.id}`, { method: 'DELETE' })
    if (!r.ok) { setAviso(await mensagem(r)); return }
    router.push('/consultorias')
  }

  return (
    <div className="space-y-5">
      <Link href="/consultorias" className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[var(--color-copper)] hover:underline"><ArrowLeft size={13} /> Todas as consultorias</Link>

      <div className={cartao}>
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div className="min-w-0 flex-1">
            {editandoTexto
              ? <EditarTextos c={c} onSalvar={async d => { if (await mudar(d)) setEditandoTexto(false) }} onCancelar={() => setEditandoTexto(false)} />
              : (
                <>
                  <h1 className="font-brand text-[26px] font-semibold text-[var(--color-ink)] leading-tight">{c.titulo}</h1>
                  {c.descricao && <p className="mt-2 text-[13px] text-[var(--color-ink-2,#374151)] whitespace-pre-wrap">{c.descricao}</p>}
                  <button onClick={() => setEditandoTexto(true)} className="mt-2 inline-flex items-center gap-1 text-[12px] font-semibold text-[var(--color-ink-3)] hover:underline"><Pencil size={12} /> Editar assunto e pedido</button>
                </>
              )}
          </div>
          <span className={cn('shrink-0 text-[11px] font-semibold px-2.5 py-1 rounded-full', COR_STATUS[c.status])}>{ROTULO_STATUS[c.status]}</span>
        </div>

        <dl className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4 text-[13px]">
          <div className="sm:col-span-2">
            <dt className="text-[11px] font-semibold uppercase tracking-wider text-[var(--color-ink-3)] mb-1">Cliente</dt>
            <dd>
              {editandoCliente ? (
                <div className="space-y-1.5">
                  <SearchableCombobox
                    value="" onChange={async v => { if (v && (await mudar({ cliente_id: v }))) setEditandoCliente(false) }}
                    loadOptions={async q => fetchClienteOptions(q, 10)} placeholder="Buscar outro cliente…" searchPlaceholder="Buscar por nome, CPF/CNPJ, telefone ou e-mail"
                    emptyText="Digite para buscar clientes." noResultsText="Nenhum cliente encontrado."
                  />
                  <button onClick={() => setEditandoCliente(false)} className="text-[12px] font-semibold text-[var(--color-ink-3)] hover:underline">Cancelar</button>
                </div>
              ) : (
                <>
                  {c.cliente_id
                    ? <Link href={`/clientes/${c.cliente_id}`} className="font-semibold text-[var(--color-ink)] hover:underline">{c.cliente_nome ?? 'Cliente'}</Link>
                    : <span className="text-[var(--color-ink-3)]">Cliente removido do cadastro</span>}
                  <button onClick={() => setEditandoCliente(true)} className="ml-2 text-[12px] font-semibold text-[var(--color-ink-3)] hover:underline">trocar</button>
                </>
              )}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] font-semibold uppercase tracking-wider text-[var(--color-ink-3)] mb-1">Situação</dt>
            <dd>
              <select aria-label="Situação" value={c.status} onChange={e => void mudar({ status: e.target.value as StatusConsultoria })} className={campo}>
                {STATUS_CONSULTORIA.map(s => <option key={s} value={s}>{ROTULO_STATUS[s]}</option>)}
              </select>
            </dd>
          </div>
          <div>
            <dt className="text-[11px] font-semibold uppercase tracking-wider text-[var(--color-ink-3)] mb-1">Responsável</dt>
            <dd>
              <select aria-label="Responsável" value={c.responsavel_id ?? ''} onChange={e => void mudar({ responsavel_id: e.target.value || null })} className={campo}>
                <option value="">Sem responsável</option>
                {equipe.map(p => <option key={p.id} value={p.id}>{p.nome}</option>)}
              </select>
            </dd>
          </div>
        </dl>
        <p className="mt-3 text-[12px] text-[var(--color-ink-3)]">
          {[c.area, `pedido em ${dataBR(c.data_pedido)}`, c.concluida_em ? `concluída em ${dataBR(c.concluida_em)}` : null].filter(Boolean).join(' · ')}
          {' · '}O tempo gasto continua sendo lançado em <Link href="/horas" className="underline">Horas</Link>.
        </p>
        {aviso && <p role="alert" className="mt-2 text-[12px] text-red-600">{aviso}</p>}
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] items-start">
        <Registros consultoriaId={c.id} registros={c.registros} eu={eu} />
        <Anexos consultoriaId={c.id} anexos={c.anexos} eu={eu} />
      </div>

      {podeApagarConsultoria(eu.role) && (
        <div className="flex justify-end">
          <button onClick={() => void apagarTudo()} className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-red-600 hover:underline"><Trash2 size={13} /> Apagar esta consultoria (só sócio)</button>
        </div>
      )}
    </div>
  )
}

function EditarTextos({ c, onSalvar, onCancelar }: { c: ConsultoriaCompleta; onSalvar: (d: Record<string, unknown>) => Promise<void>; onCancelar: () => void }) {
  const [titulo, setTitulo] = useState(c.titulo)
  const [area, setArea] = useState(c.area ?? '')
  const [descricao, setDescricao] = useState(c.descricao ?? '')
  const [salvando, setSalvando] = useState(false)
  return (
    <div className="space-y-2">
      <input aria-label="Assunto" value={titulo} onChange={e => setTitulo(e.target.value)} maxLength={MAX_TITULO} className={campo} />
      <input aria-label="Área" value={area} onChange={e => setArea(e.target.value)} placeholder="Área (opcional)" className={campo} />
      <textarea aria-label="O que o cliente pediu" value={descricao} onChange={e => setDescricao(e.target.value)} maxLength={MAX_DESCRICAO} rows={4} placeholder="O que o cliente pediu" className={campo} />
      <div className="flex gap-3 items-center">
        <button disabled={salvando} onClick={async () => { setSalvando(true); await onSalvar({ titulo, area, descricao }); setSalvando(false) }}
          className="px-3.5 py-2 bg-[var(--color-sidebar)] text-white text-[12px] font-semibold rounded-lg disabled:opacity-50">Salvar</button>
        <button onClick={onCancelar} className="text-[12px] font-semibold text-[var(--color-ink-3)] hover:underline">Cancelar</button>
      </div>
    </div>
  )
}

function Registros({ consultoriaId, registros, eu }: { consultoriaId: string; registros: RegistroConsultoria[]; eu: Eu }) {
  const router = useRouter()
  const [tipo, setTipo] = useState<TipoRegistro>('email_recebido')
  const [data, setData] = useState(hojeISO())
  const [assunto, setAssunto] = useState('')
  const [texto, setTexto] = useState('')
  const [salvando, setSalvando] = useState(false)
  const [aviso, setAviso] = useState('')

  async function salvar() {
    if (salvando) return
    setAviso('')
    if (!texto.trim()) { setAviso('Cole ou escreva o texto.'); return }
    setSalvando(true)
    const r = await fetch(`/api/consultorias/${consultoriaId}/registros`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tipo, data_ref: data, assunto, texto }),
    }).catch(() => null)
    setSalvando(false)
    if (!r?.ok) { setAviso(r ? await mensagem(r) : 'Sem conexão. O texto continua na caixa.'); return }
    setTexto(''); setAssunto('')
    router.refresh()
  }

  async function apagar(reg: RegistroConsultoria) {
    if (!window.confirm(`Apagar este registro (${ROTULO_REGISTRO[reg.tipo].toLowerCase()} de ${dataBR(reg.data_ref)})? Não dá para desfazer.`)) return
    const r = await fetch(`/api/consultorias/${consultoriaId}/registros?registroId=${reg.id}`, { method: 'DELETE' })
    if (!r.ok) { setAviso(await mensagem(r)); return }
    router.refresh()
  }

  return (
    <section aria-label="E-mails e respostas" className={cn(cartao, 'space-y-4')}>
      <h2 className="text-[15px] font-semibold text-[var(--color-ink)]">E-mails e respostas</h2>

      <div className="rounded-xl border border-[var(--color-border)] bg-white p-3.5 space-y-2.5">
        <div role="radiogroup" aria-label="Tipo do registro" className="flex flex-wrap gap-1.5">
          {TIPOS_REGISTRO.map(t => {
            const Icone = ICONE_REGISTRO[t]
            return (
              <button key={t} type="button" role="radio" aria-checked={tipo === t} onClick={() => setTipo(t)}
                className={cn('inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-[12px] font-semibold', tipo === t ? COR_REGISTRO[t] : 'border-[var(--color-border)] text-[var(--color-ink-3)] hover:bg-[var(--color-surface-warm)]')}>
                <Icone size={13} /> {ROTULO_REGISTRO[t]}
              </button>
            )
          })}
        </div>
        <div className="grid gap-2.5 sm:grid-cols-[1fr_9.5rem]">
          <input aria-label="Assunto do e-mail" value={assunto} onChange={e => setAssunto(e.target.value)} maxLength={MAX_ASSUNTO} placeholder="Assunto do e-mail (opcional)" className={campo} />
          <input aria-label="Data" type="date" value={data} onChange={e => setData(e.target.value)} className={campo} />
        </div>
        <textarea aria-label="Texto do e-mail ou da resposta" value={texto} onChange={e => setTexto(e.target.value)} maxLength={MAX_TEXTO} rows={7}
          placeholder={tipo === 'email_recebido' ? 'Cole aqui o e-mail que o cliente mandou…' : tipo === 'resposta_enviada' ? 'Cole aqui a resposta que demos…' : 'Escreva a anotação…'} className={cn(campo, 'resize-y')} />
        {aviso && <p role="alert" className="text-[12px] text-red-600">{aviso}</p>}
        <div className="flex justify-end">
          <button onClick={() => void salvar()} disabled={salvando} className="inline-flex items-center gap-2 px-4 py-2.5 bg-[var(--color-sidebar)] hover:bg-[var(--color-petrol)] text-white text-[13px] font-semibold rounded-xl disabled:opacity-50">
            {salvando && <Loader2 size={14} className="animate-spin" />} Guardar
          </button>
        </div>
      </div>

      {registros.length === 0
        ? <p className="text-[13px] text-[var(--color-ink-3)]">Nada guardado ainda. Cole acima o e-mail do cliente e a nossa resposta.</p>
        : <ul className="space-y-3">{registros.map(r => <ItemRegistro key={r.id} r={r} podeApagar={podeApagarItem(r, eu)} onApagar={() => void apagar(r)} />)}</ul>}
    </section>
  )
}

function ItemRegistro({ r, podeApagar, onApagar }: { r: RegistroConsultoria; podeApagar: boolean; onApagar: () => void }) {
  const longo = r.texto.length > 600 || r.texto.split('\n').length > 10
  const [aberto, setAberto] = useState(!longo)
  const [copiado, setCopiado] = useState(false)
  const Icone = ICONE_REGISTRO[r.tipo]
  return (
    <li className="rounded-xl border border-[var(--color-border)] bg-white">
      <div className="flex items-start justify-between gap-2 px-3.5 pt-3">
        <div className="min-w-0">
          <span className={cn('inline-flex items-center gap-1.5 text-[11px] font-semibold px-2 py-1 rounded-md border', COR_REGISTRO[r.tipo])}><Icone size={12} /> {ROTULO_REGISTRO[r.tipo]}</span>
          <span className="ml-2 text-[12px] text-[var(--color-ink-3)]">{dataBR(r.data_ref)}</span>
          {r.assunto && <p className="mt-1.5 text-[13px] font-semibold text-[var(--color-ink)]">{r.assunto}</p>}
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button onClick={async () => { await navigator.clipboard?.writeText(r.texto); setCopiado(true); setTimeout(() => setCopiado(false), 1500) }}
            aria-label="Copiar o texto" title="Copiar o texto" className="p-1.5 rounded-lg text-[var(--color-ink-3)] hover:bg-[var(--color-surface-warm)]">
            {copiado ? <Check size={14} /> : <Copy size={14} />}
          </button>
          {podeApagar && <button onClick={onApagar} aria-label="Apagar este registro" title="Apagar" className="p-1.5 rounded-lg text-[var(--color-ink-3)] hover:bg-red-50 hover:text-red-600"><Trash2 size={14} /></button>}
        </div>
      </div>
      <div className="px-3.5 py-2.5">
        <p className={cn('text-[13px] text-[var(--color-ink)] whitespace-pre-wrap break-words', !aberto && 'line-clamp-6')}>{r.texto}</p>
        {longo && (
          <button onClick={() => setAberto(a => !a)} className="mt-1.5 inline-flex items-center gap-1 text-[12px] font-semibold text-[var(--color-copper)] hover:underline">
            <ChevronDown size={13} className={cn(aberto && 'rotate-180')} /> {aberto ? 'Mostrar menos' : 'Mostrar tudo'}
          </button>
        )}
      </div>
      <p className="px-3.5 pb-2.5 text-[11px] text-[var(--color-ink-3)]">Guardado por {r.autor_nome} em {quando(r.criado_em)}</p>
    </li>
  )
}

function Anexos({ consultoriaId, anexos, eu }: { consultoriaId: string; anexos: AnexoConsultoria[]; eu: Eu }) {
  const router = useRouter()
  const input = useRef<HTMLInputElement>(null)
  const categoria = useRef<CategoriaAnexo>('outro')
  const [enviando, setEnviando] = useState('')
  const [aviso, setAviso] = useState('')

  function escolher(c: CategoriaAnexo) { categoria.current = c; input.current?.click() }

  async function enviar(arquivos: File[]) {
    setAviso('')
    const base = `/api/consultorias/${consultoriaId}/anexos`
    for (const arquivo of arquivos) {
      if (arquivo.size > MAX_BYTES) { setAviso(`${arquivo.name} passa de 50 MB.`); continue }
      setEnviando(arquivo.name)
      try {
        const pedido = await fetch(base, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ nome: arquivo.name, tamanho: arquivo.size, tipo: arquivo.type, categoria: categoria.current }) })
        if (!pedido.ok) { setAviso(await mensagem(pedido)); continue }
        const d = await pedido.json() as { bucket: string; caminho: string; token: string; anexoId: string }
        const { error } = await createClient().storage.from(d.bucket).uploadToSignedUrl(d.caminho, d.token, arquivo, { contentType: arquivo.type || 'application/octet-stream' })
        if (error) { setAviso(`Não consegui enviar ${arquivo.name}.`); continue }
        const fim = await fetch(base, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ anexoId: d.anexoId }) })
        if (!fim.ok) setAviso(await mensagem(fim))
      } catch {
        setAviso(`Não consegui enviar ${arquivo.name}.`)
      }
    }
    setEnviando('')
    router.refresh()
  }

  async function apagar(a: AnexoConsultoria) {
    if (!window.confirm(`Apagar o arquivo "${a.nome}"? Ele é removido e não dá para desfazer.`)) return
    const r = await fetch(`/api/consultorias/${consultoriaId}/anexos?anexoId=${a.id}`, { method: 'DELETE' })
    if (!r.ok) setAviso(await mensagem(r))
    router.refresh()
  }

  return (
    <section aria-label="Arquivos" className={cn(cartao, 'space-y-3')}>
      <h2 className="flex items-center gap-2 text-[15px] font-semibold text-[var(--color-ink)]"><Paperclip size={15} /> Arquivos</h2>
      <p className="text-[12px] text-[var(--color-ink-3)]">Envie o e-mail salvo (.eml, .msg, PDF) ou a resposta em Word/PDF. Até 50 MB cada.</p>
      <div className="flex flex-wrap gap-1.5">
        {CATEGORIAS_ANEXO.map(c => (
          <button key={c} type="button" disabled={!!enviando} onClick={() => escolher(c)}
            className="px-3 py-1.5 rounded-lg border border-[var(--color-border)] text-[12px] font-semibold text-[var(--color-ink)] hover:bg-[var(--color-surface-warm)] disabled:opacity-50">
            Enviar {ROTULO_ANEXO[c].toLowerCase()}
          </button>
        ))}
      </div>
      <input ref={input} type="file" multiple className="hidden" aria-label="Escolher arquivos"
        onChange={e => { const f = Array.from(e.target.files ?? []); e.target.value = ''; if (f.length) void enviar(f) }} />
      {enviando && <p className="flex items-center gap-2 text-[12px] text-[var(--color-ink-3)]"><Loader2 size={13} className="animate-spin" /> Enviando {enviando}…</p>}
      {aviso && <p role="alert" className="text-[12px] text-red-600">{aviso}</p>}
      {anexos.length === 0 && !enviando && <p className="text-[13px] text-[var(--color-ink-3)]">Nenhum arquivo.</p>}
      <ul className="space-y-2">
        {anexos.map(a => (
          <li key={a.id} className="flex items-center gap-2.5 rounded-xl border border-[var(--color-border)] bg-white px-3 py-2.5">
            <Download size={14} className="shrink-0 text-[var(--color-ink-3)]" />
            <div className="min-w-0 flex-1">
              <a href={`/api/consultorias/${consultoriaId}/anexos/${a.id}`} className="block truncate text-[13px] font-semibold text-[var(--color-ink)] hover:underline">{a.nome}</a>
              <p className="text-[11px] text-[var(--color-ink-3)]">{[ROTULO_ANEXO[a.categoria], a.autor_nome, quando(a.criado_em), tamanhoLegivel(a.tamanho)].filter(Boolean).join(' · ')}</p>
            </div>
            {podeApagarItem(a, eu) && <button onClick={() => void apagar(a)} aria-label={`Apagar ${a.nome}`} className="text-[var(--color-ink-3)] hover:text-red-600"><Trash2 size={14} /></button>}
          </li>
        ))}
      </ul>
    </section>
  )
}
