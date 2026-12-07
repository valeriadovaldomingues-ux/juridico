'use client'

import { useMemo, useState } from 'react'
import { AlertCircle, Download, FileText, Loader2, Plus, Search, Trash2, Upload, X } from 'lucide-react'
import { cn, formatDate } from '@/lib/utils'
import type { UserRole } from '@/types'
import type { InpiProcesso } from '@/types/inpi'
import { CERTIFICADO_MAX_BYTES, SITUACAO_SOFTWARE, buscarSoftware, type SituacaoSoftware } from '@/lib/inpi/software'

interface Props {
  initialRegistros: InpiProcesso[]
  clientes: { id: string; nome: string }[]
  role: UserRole
}

const VAZIO = {
  titulo: '', numero_processo: '', status: 'em_andamento', titulares: '', autores: '', cliente_id: '',
  data_criacao: '', data_deposito: '', data_publicacao: '', data_certificado: '',
  versao: '', linguagens: '', hash_algoritmo: '', hash_resumo: '', observacoes: '',
}
type Formulario = typeof VAZIO

const COR: Record<string, string> = {
  em_andamento: 'bg-blue-50 text-blue-700', concedido: 'bg-emerald-50 text-emerald-700',
  indeferido: 'bg-rose-50 text-rose-700', arquivado: 'bg-zinc-100 text-zinc-600',
}
const rotulo = (s: string) => SITUACAO_SOFTWARE[s as SituacaoSoftware] ?? s
const data = (v: string | null | undefined) => (v ? formatDate(v) : '—')
const campo = 'w-full px-3 py-2 rounded-lg border border-[#d8dee8] text-[13px] bg-white'

export default function SoftwarePage({ initialRegistros, clientes, role }: Props) {
  const [registros, setRegistros] = useState(initialRegistros)
  const [selecionado, setSelecionado] = useState('')
  const [busca, setBusca] = useState('')
  const [situacao, setSituacao] = useState('')
  const [modal, setModal] = useState<'novo' | 'editar' | null>(null)
  const [form, setForm] = useState<Formulario>(VAZIO)
  const [salvando, setSalvando] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState('')

  const podeEditar = role !== 'estagiario' && role !== 'comercial'
  const lista = useMemo(
    () => buscarSoftware(registros.filter(p => !situacao || p.status === situacao), busca)
      .sort((a, b) => a.titulo.localeCompare(b.titulo, 'pt-BR', { numeric: true })),
    [registros, busca, situacao],
  )
  const atual = lista.find(p => p.id === selecionado) ?? lista[0] ?? null
  const trocar = (p: InpiProcesso) => setRegistros(prev => (prev.some(x => x.id === p.id) ? prev.map(x => (x.id === p.id ? p : x)) : [p, ...prev]))

  function abrir(tipo: 'novo' | 'editar') {
    setErro('')
    setForm(tipo === 'novo' || !atual
      ? VAZIO
      : Object.fromEntries(Object.keys(VAZIO).map(k => [k, (atual as unknown as Record<string, string | null>)[k] ?? ''])) as Formulario)
    setModal(tipo)
  }

  async function salvar() {
    setSalvando(true); setErro('')
    const editando = modal === 'editar' && atual
    const res = await fetch(editando ? `/api/inpi/software/${atual.id}` : '/api/inpi/software', {
      method: editando ? 'PATCH' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form),
    }).catch(() => null)
    const corpo = await res?.json().catch(() => ({}))
    setSalvando(false)
    if (!res?.ok) { setErro(corpo?.error ?? 'Não foi possível salvar.'); return }
    trocar(corpo); setSelecionado(corpo.id); setBusca(''); setSituacao(''); setModal(null)
  }

  async function anexar(registro: InpiProcesso, arquivo: File) {
    setErro('')
    if (arquivo.size > CERTIFICADO_MAX_BYTES) { setErro('O PDF passa de 4 MB. Envie uma versão menor.'); return }
    if (registro.certificado_path && !window.confirm('Substituir o certificado já anexado?')) return
    setEnviando(true)
    const corpoEnvio = new FormData()
    corpoEnvio.append('arquivo', arquivo)
    const res = await fetch(`/api/inpi/software/${registro.id}/certificado`, { method: 'POST', body: corpoEnvio }).catch(() => null)
    const corpo = await res?.json().catch(() => ({}))
    setEnviando(false)
    if (!res?.ok) { setErro(corpo?.error ?? 'Não foi possível enviar o arquivo.'); return }
    trocar(corpo)
  }

  async function excluir(registro: InpiProcesso) {
    if (window.prompt(`Excluir "${registro.titulo}" e o certificado anexado? Não dá para desfazer. Digite EXCLUIR para confirmar.`) !== 'EXCLUIR') return
    const res = await fetch(`/api/inpi/software/${registro.id}`, { method: 'DELETE' }).catch(() => null)
    if (!res?.ok) { setErro('Não foi possível excluir.'); return }
    setRegistros(prev => prev.filter(x => x.id !== registro.id))
  }

  const entrada = (k: keyof Formulario, texto: string, extra: { tipo?: string; dica?: string; largo?: boolean } = {}) => (
    <label className={cn('block space-y-1', extra.largo && 'md:col-span-2')}>
      <span className="text-[12px] font-medium text-[#34495e]">{texto}</span>
      <input name={k} type={extra.tipo ?? 'text'} value={form[k]} placeholder={extra.dica} onChange={e => setForm(f => ({ ...f, [k]: e.target.value }))} className={campo} />
    </label>
  )
  const info = (texto: string, valor: string | null | undefined, largo = false) => (
    <div className={cn('rounded-lg bg-[#F7F9F9] px-3 py-2', largo && 'col-span-2')}>
      <p className="text-[11px] text-[#7a8899]">{texto}</p>
      <p className="text-[13px] font-medium text-[#0f1923] break-words whitespace-pre-wrap">{valor || '—'}</p>
    </div>
  )
  const chip = (s: string) => <span className={cn('inline-block px-2 py-1 rounded-md text-[11px] font-medium', COR[s] ?? 'bg-zinc-100 text-zinc-600')}>{rotulo(s)}</span>

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h2 className="text-[22px] font-semibold text-[#0f1923] tracking-tight">Programas de Computador</h2>
          <p className="text-[13px] text-[#7a8899] mt-0.5">Registros de software no INPI e seus certificados.</p>
        </div>
        {podeEditar && (
          <button onClick={() => abrir('novo')} className="inline-flex items-center gap-2 px-3 py-2 bg-[#0F3D3E] hover:bg-[#145A5B] text-white text-[13px] font-medium rounded-lg">
            <Plus size={15} /> Novo registro de software
          </button>
        )}
      </div>

      {erro && !modal && (
        <div role="alert" className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[13px] text-rose-700">
          <AlertCircle size={16} className="mt-0.5" /><span>{erro}</span>
          <button onClick={() => setErro('')} className="ml-auto"><X size={14} /></button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_400px] gap-4 items-start">
        <section className="space-y-3">
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-[#e8edf2] bg-white p-3">
            <div className="relative flex-1 min-w-[220px]">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#9ca3af]" />
              <input name="busca-software" value={busca} onChange={e => setBusca(e.target.value)} placeholder="Buscar por título, número do processo ou titular" className="w-full pl-9 pr-3 py-2 rounded-lg border border-[#d8dee8] text-[13px]" />
            </div>
            <select value={situacao} onChange={e => setSituacao(e.target.value)} aria-label="Situação" className="px-3 py-2 rounded-lg border border-[#d8dee8] text-[13px] bg-white">
              <option value="">Todas as situações</option>
              {Object.entries(SITUACAO_SOFTWARE).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </div>
          <div className="overflow-x-auto rounded-lg border border-[#e8edf2] bg-white">
            <table className="w-full text-left">
              <thead className="bg-[#F7F9F9] text-[11px] uppercase tracking-wide text-[#7a8899]">
                <tr>{['Título do programa', 'Nº do processo', 'Titular(es)', 'Situação', 'Certificado'].map(t => <th key={t} className="px-4 py-3 font-semibold">{t}</th>)}</tr>
              </thead>
              <tbody className="divide-y divide-[#eef2f5]">
                {lista.map(p => (
                  <tr key={p.id} onClick={() => setSelecionado(p.id)} className={cn('cursor-pointer hover:bg-[#F7F9F9]', atual?.id === p.id && 'bg-[#eef7f7]')}>
                    <td className="px-4 py-3 text-[13px] font-medium text-[#0f1923]">{p.titulo}</td>
                    <td className="px-4 py-3 text-[13px] text-[#34495e] whitespace-nowrap">{p.numero_processo}</td>
                    <td className="px-4 py-3 text-[13px] text-[#34495e]">{p.titulares || p.cliente?.nome || '—'}</td>
                    <td className="px-4 py-3">{chip(p.status)}</td>
                    <td className="px-4 py-3 text-[12px] text-[#7a8899]">{p.certificado_path ? <span className="inline-flex items-center gap-1 text-emerald-700"><FileText size={12} /> Anexado</span> : '—'}</td>
                  </tr>
                ))}
                {lista.length === 0 && <tr><td colSpan={5} className="px-4 py-10 text-center text-[13px] text-[#7a8899]">Nenhum registro de software encontrado.</td></tr>}
              </tbody>
            </table>
          </div>
        </section>

        <aside className="rounded-lg border border-[#e8edf2] bg-white p-4 space-y-3">
          {!atual ? <p className="py-12 text-center text-[13px] text-[#7a8899]">Selecione ou cadastre um programa.</p> : (
            <>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-[16px] font-semibold text-[#0f1923]">{atual.titulo}</h3>
                  <p className="text-[12px] text-[#7a8899] mt-0.5">Nº {atual.numero_processo}</p>
                </div>
                {chip(atual.status)}
              </div>
              <div className="grid grid-cols-2 gap-2">
                {info('Titular(es)', atual.titulares, true)}
                {info('Autor(es)', atual.autores, true)}
                {info('Cliente do PEDV', atual.cliente?.nome, true)}
                {info('Criação', data(atual.data_criacao))}
                {info('Depósito', data(atual.data_deposito))}
                {info('Publicação', data(atual.data_publicacao))}
                {info('Expedição do certificado', data(atual.data_certificado))}
                {info('Versão', atual.versao)}
                {info('Linguagens', atual.linguagens)}
                {info('Algoritmo', atual.hash_algoritmo)}
                {info('Resumo digital (hash)', atual.hash_resumo, true)}
                {atual.observacoes && info('Observações', atual.observacoes, true)}
              </div>
              <div className="rounded-lg border border-[#e8edf2] p-3 space-y-2">
                <p className="text-[12px] font-semibold text-[#34495e]">Certificado (PDF)</p>
                {atual.certificado_path
                  ? <a href={`/api/inpi/software/${atual.id}/certificado`} className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#145A5B] hover:underline"><Download size={14} /> Baixar {atual.certificado_nome}</a>
                  : <p className="text-[12px] text-[#9aa5b1]">Nenhum certificado anexado.</p>}
                {podeEditar && (
                  <label className="flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-[#d8dee8] text-[13px] font-medium text-[#34495e] cursor-pointer hover:bg-[#F7F9F9]">
                    {enviando ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
                    {atual.certificado_path ? 'Substituir o certificado' : 'Anexar o certificado'}
                    <input type="file" accept="application/pdf,.pdf" className="sr-only" disabled={enviando}
                      onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void anexar(atual, f) }} />
                  </label>
                )}
              </div>
              {podeEditar && <button onClick={() => abrir('editar')} className="w-full px-3 py-2 rounded-lg border border-[#d8dee8] text-[13px] font-medium text-[#34495e] hover:bg-[#F7F9F9]">Editar registro</button>}
              {role === 'socio' && (
                <button onClick={() => excluir(atual)} className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-rose-200 text-rose-700 text-[13px] font-medium hover:bg-rose-50"><Trash2 size={15} /> Excluir registro</button>
              )}
            </>
          )}
        </aside>
      </div>

      {modal && (
        <div className="fixed inset-0 z-50 bg-black/25 flex items-center justify-center p-4">
          <form onSubmit={e => { e.preventDefault(); void salvar() }} className="w-full max-w-2xl max-h-[92vh] flex flex-col rounded-lg bg-white shadow-xl border border-[#e8edf2]">
            <div className="px-5 py-4 border-b border-[#eef2f5] flex items-center justify-between">
              <h3 className="text-[16px] font-semibold text-[#0f1923]">{modal === 'novo' ? 'Novo registro de software' : 'Editar registro de software'}</h3>
              <button type="button" onClick={() => { setModal(null); setErro('') }}><X size={18} /></button>
            </div>
            <div className="p-5 overflow-y-auto grid grid-cols-1 md:grid-cols-2 gap-4">
              {entrada('titulo', 'Título do programa *', { largo: true })}
              {entrada('numero_processo', 'Número do processo no INPI *', { dica: 'Ex.: BR512026010305-3' })}
              <label className="block space-y-1">
                <span className="text-[12px] font-medium text-[#34495e]">Situação</span>
                <select name="status" value={form.status} onChange={e => setForm(f => ({ ...f, status: e.target.value }))} className={campo}>
                  {Object.entries(SITUACAO_SOFTWARE).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                </select>
              </label>
              {entrada('titulares', 'Titular(es)', { dica: 'Pessoa física ou empresa', largo: true })}
              {entrada('autores', 'Autor(es)', { largo: true })}
              <label className="block space-y-1 md:col-span-2">
                <span className="text-[12px] font-medium text-[#34495e]">Cliente do PEDV (opcional)</span>
                <select name="cliente_id" value={form.cliente_id} onChange={e => setForm(f => ({ ...f, cliente_id: e.target.value }))} className={campo}>
                  <option value="">Sem vínculo</option>
                  {clientes.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
                </select>
              </label>
              <p className="md:col-span-2 text-[11px] text-[#7a8899]">Preencha só as datas que constam na documentação.</p>
              {entrada('data_criacao', 'Data de criação', { tipo: 'date' })}
              {entrada('data_deposito', 'Data de depósito', { tipo: 'date' })}
              {entrada('data_publicacao', 'Data de publicação', { tipo: 'date' })}
              {entrada('data_certificado', 'Expedição do certificado', { tipo: 'date' })}
              {entrada('versao', 'Versão')}
              {entrada('linguagens', 'Linguagens')}
              {entrada('hash_algoritmo', 'Algoritmo do resumo digital', { dica: 'Ex.: SHA-512' })}
              {entrada('hash_resumo', 'Resumo digital (hash)')}
              <label className="block space-y-1 md:col-span-2">
                <span className="text-[12px] font-medium text-[#34495e]">Observações</span>
                <textarea name="observacoes" rows={3} value={form.observacoes} onChange={e => setForm(f => ({ ...f, observacoes: e.target.value }))} className={cn(campo, 'resize-none')} />
              </label>
              {erro && <p role="alert" className="md:col-span-2 text-[13px] text-rose-700">{erro}</p>}
            </div>
            <div className="px-5 py-4 border-t border-[#eef2f5] flex justify-end gap-2">
              <button type="button" onClick={() => { setModal(null); setErro('') }} className="px-3 py-2 rounded-lg border border-[#d8dee8] text-[13px]">Cancelar</button>
              <button type="submit" disabled={salvando} className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-[#0F3D3E] text-white text-[13px] font-medium disabled:opacity-60">
                {salvando && <Loader2 size={15} className="animate-spin" />} Salvar
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}
