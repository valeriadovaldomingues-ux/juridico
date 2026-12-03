'use client'

import { useState } from 'react'
import Link from 'next/link'
import { AlertTriangle, ArrowLeft, CheckCircle2, FileText, Loader2, Plus, Sparkles, Trash2, Upload } from 'lucide-react'
import type { ExtracaoContratoSocial } from '@/lib/documentos-pecas/contrato-social'
import { cn } from '@/lib/utils'
import SeletorClienteProcuracao from '@/components/documentos/SeletorClienteProcuracao'
import { dadosPJDoCliente } from '@/lib/documentos-pecas/cliente-para-procuracao'

interface Pessoa { nome: string; cargo: string; assina: boolean }
const LIMITE_BYTES = 4 * 1024 * 1024
const input = 'w-full rounded-lg border border-[#E2DDD8] bg-[#FAF9F7] px-3 py-2 text-[13px] text-[#1B2A4E] outline-none focus:border-[#B8864B] focus:bg-white'
const rotulo = 'mb-1 block text-[12px] font-semibold text-[#1B2A4E]'

export default function ProcuracaoPJPage() {
  const [arquivos, setArquivos] = useState<File[]>([])
  const [lendo, setLendo] = useState(false)
  const [gerando, setGerando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [mostrarForm, setMostrarForm] = useState(false)
  const [alertas, setAlertas] = useState<string[]>([])
  const [ausentes, setAusentes] = useState<string[]>([])
  const [clausula, setClausula] = useState('')
  const [documentos, setDocumentos] = useState<string[]>([])
  const [uso, setUso] = useState<{ entradaTokens: number; saidaTokens: number } | null>(null)

  const [razaoSocial, setRazaoSocial] = useState('')
  const [cnpj, setCnpj] = useState('')
  const [sede, setSede] = useState('')
  const [cidade, setCidade] = useState('')
  const [uf, setUf] = useState('')
  const [pessoas, setPessoas] = useState<Pessoa[]>([])
  const [conjunta, setConjunta] = useState(false)
  const [acao, setAcao] = useState('')
  const [processo, setProcesso] = useState('')
  const [parteContraria, setParteContraria] = useState('')
  const [confirmou, setConfirmou] = useState(false)

  function escolherArquivos(lista: FileList | null) {
    setErro(null)
    const novos = [...(lista ?? [])]
    const total = novos.reduce((s, f) => s + f.size, 0)
    if (novos.length > 5) return setErro('Envie no máximo 5 arquivos.')
    if (total > LIMITE_BYTES) return setErro('Os arquivos somam mais de 4 MB. Envie só as páginas necessárias (administração e última alteração) ou comprima o PDF.')
    setArquivos(novos)
  }

  async function lerContrato() {
    setLendo(true); setErro(null)
    try {
      const fd = new FormData()
      arquivos.forEach(f => fd.append('arquivos', f))
      const res = await fetch('/api/documentos/procuracao-pj/extrair', { method: 'POST', body: fd })
      const j = await res.json().catch(() => null) as { dados?: ExtracaoContratoSocial; uso?: { entradaTokens: number; saidaTokens: number }; error?: string } | null
      if (!res.ok || !j?.dados) throw new Error(j?.error ?? 'Não foi possível ler o documento.')
      const d = j.dados
      setRazaoSocial(d.razaoSocial); setCnpj(d.cnpj); setSede(d.sede); setCidade(d.cidade); setUf(d.uf)
      setPessoas(d.pessoas.map(p => ({ nome: p.nome, cargo: p.cargo ?? '', assina: p.administra })))
      setConjunta(d.formaDeRepresentacao === 'conjuntamente')
      setAlertas(d.alertas); setAusentes(d.camposAusentes); setClausula(d.clausulaRepresentacao); setDocumentos(d.documentos)
      setUso(j.uso ?? null); setConfirmou(false); setMostrarForm(true)
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Erro ao ler o documento.')
    } finally { setLendo(false) }
  }

  function preencherComCliente(c: Parameters<typeof dadosPJDoCliente>[0]) {
    const d = dadosPJDoCliente(c)
    setRazaoSocial(d.razaoSocial); setCnpj(d.cnpj); setSede(d.sede); setCidade(d.cidade); setUf(d.uf)
    setPessoas(d.representante ? [{ nome: d.representante, cargo: 'administrador', assina: true }] : [])
    setAlertas([]); setClausula(''); setDocumentos([]); setUso(null); setConfirmou(false)
    setAusentes([!d.sede && 'endereço da sede', !d.representante && 'representante (quem assina)'].filter(Boolean) as string[])
    setMostrarForm(true)
  }

  const signatarios = pessoas.filter(p => p.assina && p.nome.trim())
  const faltam = [
    !razaoSocial.trim() && 'razão social', !cnpj.trim() && 'CNPJ', !sede.trim() && 'endereço da sede',
    signatarios.length === 0 && 'ao menos um representante que assina',
  ].filter(Boolean) as string[]

  async function gerar() {
    setGerando(true); setErro(null)
    try {
      const res = await fetch('/api/documentos/procuracao-pj/gerar', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          razaoSocial, cnpj, sede, cidade, uf, assinaturaConjunta: conjunta, acao, processo, parteContraria,
          representantes: signatarios.map(p => ({ nome: p.nome, cargo: p.cargo })), confirmouRevisao: confirmou,
        }),
      })
      if (!res.ok) throw new Error(((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? 'Erro ao gerar o PDF.')
      const url = URL.createObjectURL(await res.blob())
      const a = document.createElement('a')
      a.href = url; a.download = `procuracao-${razaoSocial.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40) || 'empresa'}.pdf`
      a.click(); URL.revokeObjectURL(url)
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Erro ao gerar o PDF.')
    } finally { setGerando(false) }
  }

  const atualizarPessoa = (i: number, p: Partial<Pessoa>) => setPessoas(l => l.map((x, k) => (k === i ? { ...x, ...p } : x)))

  return (
    <div className="mx-auto max-w-4xl space-y-5 p-6">
      <div>
        <Link href="/documentos" className="mb-2 inline-flex items-center gap-1 text-[12px] text-[#7a8899] hover:text-[#1B2A4E]"><ArrowLeft size={13} /> Documentos</Link>
        <h1 className="text-[22px] font-semibold text-[#1B2A4E]">Procuração de pessoa jurídica</h1>
        <p className="text-[13px] text-[#7a8899]">Envie o contrato social, confira os dados lidos e baixe a procuração no modelo do escritório.</p>
      </div>

      <section className="rounded-lg border border-[#E2DDD8] bg-white p-5 shadow-sm">
        <div className="flex items-center gap-2"><Sparkles size={16} className="text-[#B8864B]" /><h2 className="text-[15px] font-semibold text-[#1B2A4E]">1. Contrato social</h2></div>
        <p className="mt-1 text-[12px] text-[#7a8899]">PDF, JPG ou PNG (pode ser escaneado), até 5 arquivos e 4 MB no total. Inclua a última alteração contratual. O arquivo é enviado à IA só para esta leitura e não fica salvo.</p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-[#D8C4AA] bg-white px-3 py-2 text-[12px] font-semibold text-[#1B2A4E] hover:bg-[#F7F4EF]">
            <Upload size={14} /> Escolher arquivos
            <input type="file" multiple accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" className="hidden" onChange={e => escolherArquivos(e.target.files)} />
          </label>
          <button type="button" onClick={lerContrato} disabled={arquivos.length === 0 || lendo}
            className="flex items-center gap-2 rounded-lg bg-[#1B2A4E] px-4 py-2 text-[12px] font-semibold text-white hover:bg-[#25365F] disabled:opacity-50">
            {lendo ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />} {lendo ? 'Lendo…' : 'Ler contrato social'}
          </button>
          {!mostrarForm && <button type="button" onClick={() => setMostrarForm(true)} className="text-[12px] text-[#7a8899] underline hover:text-[#1B2A4E]">ou preencher à mão</button>}
        </div>
        <div className="mt-4 border-t border-[#F0ECE6] pt-3"><SeletorClienteProcuracao tipoEsperado="pj" onCarregar={preencherComCliente} /></div>
        {arquivos.length > 0 && <ul className="mt-3 space-y-1 text-[12px] text-[#1B2A4E]">{arquivos.map(f => <li key={f.name} className="flex items-center gap-1.5"><FileText size={13} /> {f.name}</li>)}</ul>}
      </section>

      {erro && <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-[13px] text-red-700"><AlertTriangle size={15} className="mt-0.5 shrink-0" />{erro}</div>}

      {mostrarForm && (
        <section className="space-y-4 rounded-lg border border-[#E2DDD8] bg-white p-5 shadow-sm">
          <h2 className="text-[15px] font-semibold text-[#1B2A4E]">2. Conferir os dados</h2>

          {documentos.length > 0 && <p className="text-[12px] text-[#7a8899]">Documentos lidos: {documentos.join('; ')}</p>}
          {(alertas.length > 0 || ausentes.length > 0) && (
            <div className="space-y-1 rounded-lg border border-amber-200 bg-amber-50 p-3 text-[12px] text-amber-900">
              {ausentes.length > 0 && <p><b>Não encontrei:</b> {ausentes.join(', ')}. Preencha abaixo.</p>}
              {alertas.map(a => <p key={a}>• {a}</p>)}
            </div>
          )}
          {clausula && <p className="rounded-lg bg-[#F7F4EF] p-3 text-[12px] italic text-[#1B2A4E]">Trecho do documento sobre a administração: {clausula}</p>}

          <div className="grid gap-3 sm:grid-cols-[1fr_220px]">
            <div><label className={rotulo}>Razão social</label><input className={input} value={razaoSocial} onChange={e => setRazaoSocial(e.target.value)} /></div>
            <div><label className={rotulo}>CNPJ</label><input className={input} value={cnpj} onChange={e => setCnpj(e.target.value)} /></div>
          </div>
          <div><label className={rotulo}>Endereço da sede (completo, com CEP)</label><input className={input} value={sede} onChange={e => setSede(e.target.value)} /></div>
          <div className="grid gap-3 sm:grid-cols-[1fr_90px]">
            <div><label className={rotulo}>Cidade (vai na linha da data)</label><input className={input} value={cidade} onChange={e => setCidade(e.target.value)} /></div>
            <div><label className={rotulo}>UF</label><input className={input} maxLength={2} value={uf} onChange={e => setUf(e.target.value.toUpperCase())} /></div>
          </div>

          <div>
            <label className={rotulo}>Quem assina pela empresa (só o nome entra na procuração)</label>
            <div className="space-y-2">
              {pessoas.map((p, i) => (
                <div key={i} className="grid items-center gap-2 sm:grid-cols-[24px_1fr_180px_32px]">
                  <input type="checkbox" checked={p.assina} onChange={e => atualizarPessoa(i, { assina: e.target.checked })} aria-label="Assina" />
                  <input className={input} placeholder="Nome completo" value={p.nome} onChange={e => atualizarPessoa(i, { nome: e.target.value })} />
                  <input className={input} placeholder="Cargo (administrador)" value={p.cargo} onChange={e => atualizarPessoa(i, { cargo: e.target.value })} />
                  <button type="button" onClick={() => setPessoas(l => l.filter((_, k) => k !== i))} className="text-[#7a8899] hover:text-red-600" aria-label="Remover"><Trash2 size={15} /></button>
                </div>
              ))}
              <button type="button" onClick={() => setPessoas(l => [...l, { nome: '', cargo: 'administrador', assina: true }])} className="flex items-center gap-1 text-[12px] font-semibold text-[#1B2A4E] hover:underline"><Plus size={13} /> Adicionar pessoa</button>
            </div>
            <label className="mt-2 flex items-center gap-2 text-[12px] text-[#1B2A4E]"><input type="checkbox" checked={conjunta} onChange={e => setConjunta(e.target.checked)} /> O contrato social exige assinatura em conjunto</label>
          </div>

          <div className="rounded-lg border border-[#E2DDD8] p-3">
            <p className="mb-2 text-[12px] font-semibold text-[#1B2A4E]">Processo específico (opcional)</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <div><label className={rotulo}>Ação</label><input className={input} placeholder="Ação de Execução Extrajudicial" value={acao} onChange={e => setAcao(e.target.value)} /></div>
              <div><label className={rotulo}>Autos nº</label><input className={input} value={processo} onChange={e => setProcesso(e.target.value)} /></div>
            </div>
            <div className="mt-3"><label className={rotulo}>Em face de</label><input className={input} value={parteContraria} onChange={e => setParteContraria(e.target.value)} /></div>
          </div>

          <label className="flex items-start gap-2 text-[12px] text-[#1B2A4E]">
            <input type="checkbox" className="mt-0.5" checked={confirmou} onChange={e => setConfirmou(e.target.checked)} />
            Conferi todos os dados com o contrato social (a IA pode errar nomes e números).
          </label>

          <div className="flex flex-wrap items-center gap-3">
            <button type="button" onClick={gerar} disabled={gerando || !confirmou || faltam.length > 0}
              className={cn('flex items-center gap-2 rounded-lg bg-[#1B2A4E] px-4 py-2.5 text-[13px] font-semibold text-white hover:bg-[#25365F]', (gerando || !confirmou || faltam.length > 0) && 'opacity-50')}>
              {gerando ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />} Gerar procuração (PDF)
            </button>
            {faltam.length > 0 && <span className="text-[12px] text-amber-700">Falta: {faltam.join(', ')}</span>}
            {uso && <span className="text-[11px] text-[#7a8899]">Leitura: {uso.entradaTokens.toLocaleString('pt-BR')} tokens lidos, {uso.saidaTokens.toLocaleString('pt-BR')} escritos</span>}
          </div>
        </section>
      )}
    </div>
  )
}
