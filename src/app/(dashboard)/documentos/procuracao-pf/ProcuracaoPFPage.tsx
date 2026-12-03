'use client'

import { useState } from 'react'
import Link from 'next/link'
import { AlertTriangle, ArrowLeft, CheckCircle2, FileText, Loader2, Sparkles, Upload } from 'lucide-react'
import { camposFaltantesProcuracaoPF, mencionaCitacao } from '@/lib/documentos-pecas/procuracao-pf'
import { cn } from '@/lib/utils'
import SeletorClienteProcuracao from '@/components/documentos/SeletorClienteProcuracao'
import { dadosPFDoCliente } from '@/lib/documentos-pecas/cliente-para-procuracao'
import type { ExtracaoDocumentoPessoal } from '@/lib/documentos-pecas/documento-pessoal'

const LIMITE_BYTES = 4 * 1024 * 1024
const input = 'w-full rounded-lg border border-[#E2DDD8] bg-[#FAF9F7] px-3 py-2 text-[13px] text-[#1B2A4E] outline-none focus:border-[#B8864B] focus:bg-white'
const rotulo = 'mb-1 block text-[12px] font-semibold text-[#1B2A4E]'

export default function ProcuracaoPFPage() {
  const [nome, setNome] = useState('')
  const [nacionalidade, setNacionalidade] = useState('brasileiro(a)')
  const [estadoCivil, setEstadoCivil] = useState('')
  const [profissao, setProfissao] = useState('')
  const [cpf, setCpf] = useState('')
  const [rg, setRg] = useState('')
  const [endereco, setEndereco] = useState('')
  const [cidade, setCidade] = useState('')
  const [uf, setUf] = useState('')
  const [poderesEspecificos, setPoderesEspecificos] = useState('')
  const [acao, setAcao] = useState('')
  const [processo, setProcesso] = useState('')
  const [parteContraria, setParteContraria] = useState('')
  const [gerando, setGerando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [arquivos, setArquivos] = useState<File[]>([])
  const [lendo, setLendo] = useState(false)
  const [lidoPorIA, setLidoPorIA] = useState(false)
  const [confirmou, setConfirmou] = useState(false)
  const [alertas, setAlertas] = useState<string[]>([])
  const [ausentes, setAusentes] = useState<string[]>([])
  const [documentos, setDocumentos] = useState<string[]>([])
  const [uso, setUso] = useState<{ entradaTokens: number; saidaTokens: number } | null>(null)

  const faltam = camposFaltantesProcuracaoPF({ nome, nacionalidade, estadoCivil, cpf, endereco })
  const citacao = mencionaCitacao(poderesEspecificos)

  async function gerar() {
    setGerando(true); setErro(null)
    try {
      const res = await fetch('/api/documentos/procuracao-pf/gerar', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ nome, nacionalidade, estadoCivil, profissao, cpf, rg, endereco, cidade, uf, poderesEspecificos, acao, processo, parteContraria, lidoPorIA, confirmouRevisao: confirmou }),
      })
      if (!res.ok) throw new Error(((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? 'Erro ao gerar o PDF.')
      const url = URL.createObjectURL(await res.blob())
      const a = document.createElement('a')
      a.href = url; a.download = `procuracao-${nome.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').slice(0, 40) || 'cliente'}.pdf`
      a.click(); URL.revokeObjectURL(url)
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Erro ao gerar o PDF.')
    } finally { setGerando(false) }
  }

  const bloqueado = gerando || faltam.length > 0 || citacao || (lidoPorIA && !confirmou)

  function escolherArquivos(lista: FileList | null) {
    setErro(null)
    const novos = [...(lista ?? [])]
    if (novos.length > 5) return setErro('Envie no máximo 5 arquivos.')
    if (novos.reduce((t, f) => t + f.size, 0) > LIMITE_BYTES) return setErro('Os arquivos somam mais de 4 MB. Envie fotos menores ou comprima o PDF.')
    setArquivos(novos)
  }

  async function lerDocumentos() {
    setLendo(true); setErro(null)
    try {
      const fd = new FormData()
      arquivos.forEach(f => fd.append('arquivos', f))
      const res = await fetch('/api/documentos/procuracao-pf/extrair', { method: 'POST', body: fd })
      const j = await res.json().catch(() => null) as { dados?: ExtracaoDocumentoPessoal; uso?: { entradaTokens: number; saidaTokens: number }; error?: string } | null
      if (!res.ok || !j?.dados) throw new Error(j?.error ?? 'Não foi possível ler os documentos.')
      const d = j.dados
      // só sobrescreve o que a IA encontrou (o que você já digitou e ela não achou fica como está)
      if (d.nome) setNome(d.nome)
      if (d.nacionalidade) setNacionalidade(d.nacionalidade)
      if (d.estadoCivil) setEstadoCivil(d.estadoCivil)
      if (d.profissao) setProfissao(d.profissao)
      if (d.cpf) setCpf(d.cpf)
      if (d.rg) setRg(d.rg)
      if (d.endereco) setEndereco(d.endereco)
      if (d.cidade) setCidade(d.cidade)
      if (d.uf) setUf(d.uf)
      setAlertas(d.alertas); setAusentes(d.camposAusentes); setDocumentos(d.documentos)
      setUso(j.uso ?? null); setLidoPorIA(true); setConfirmou(false)
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Erro ao ler os documentos.')
    } finally { setLendo(false) }
  }

  function preencherComCliente(c: Parameters<typeof dadosPFDoCliente>[0]) {
    const d = dadosPFDoCliente(c)
    setNome(d.nome); setNacionalidade(d.nacionalidade || 'brasileiro(a)'); setEstadoCivil(d.estadoCivil); setProfissao(d.profissao ?? '')
    setCpf(d.cpf); setRg(d.rg ?? ''); setEndereco(d.endereco); setCidade(d.cidade ?? ''); setUf(d.uf ?? '')
  }

  return (
    <div className="mx-auto max-w-4xl space-y-5 p-6">
      <div>
        <Link href="/documentos" className="mb-2 inline-flex items-center gap-1 text-[12px] text-[#7a8899] hover:text-[#1B2A4E]"><ArrowLeft size={13} /> Documentos</Link>
        <h1 className="text-[22px] font-semibold text-[#1B2A4E]">Procuração de pessoa física</h1>
        <p className="text-[13px] text-[#7a8899]">Preencha os dados do outorgante e baixe a procuração no modelo do escritório. Não usa IA e não tem custo.</p>
      </div>

      <section className="rounded-lg border border-[#E2DDD8] bg-white p-5 shadow-sm">
        <div className="flex items-center gap-2"><Sparkles size={16} className="text-[#B8864B]" /><h2 className="text-[15px] font-semibold text-[#1B2A4E]">Ler documentos (opcional)</h2></div>
        <p className="mt-1 text-[12px] text-[#7a8899]">RG ou CNH, comprovante de residência e, se precisar do estado civil, a certidão de casamento. PDF, JPG ou PNG, até 5 arquivos e 4 MB no total. Os arquivos são enviados à IA só para esta leitura e não ficam salvos. A IA lê só os campos da procuração.</p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-[#D8C4AA] bg-white px-3 py-2 text-[12px] font-semibold text-[#1B2A4E] hover:bg-[#F7F4EF]">
            <Upload size={14} /> Escolher arquivos
            <input type="file" multiple accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" className="hidden" onChange={e => escolherArquivos(e.target.files)} />
          </label>
          <button type="button" onClick={lerDocumentos} disabled={arquivos.length === 0 || lendo}
            className="flex items-center gap-2 rounded-lg bg-[#1B2A4E] px-4 py-2 text-[12px] font-semibold text-white hover:bg-[#25365F] disabled:opacity-50">
            {lendo ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />} {lendo ? 'Lendo…' : 'Ler documentos'}
          </button>
        </div>
        {arquivos.length > 0 && <ul className="mt-3 space-y-1 text-[12px] text-[#1B2A4E]">{arquivos.map(f => <li key={f.name} className="flex items-center gap-1.5"><FileText size={13} /> {f.name}</li>)}</ul>}
      </section>

      <section className="space-y-4 rounded-lg border border-[#E2DDD8] bg-white p-5 shadow-sm">
        <h2 className="text-[15px] font-semibold text-[#1B2A4E]">Dados do outorgante</h2>

        <SeletorClienteProcuracao tipoEsperado="pf" onCarregar={preencherComCliente} />

        {lidoPorIA && (alertas.length > 0 || ausentes.length > 0 || documentos.length > 0) && (
          <div className="space-y-1 rounded-lg border border-amber-200 bg-amber-50 p-3 text-[12px] text-amber-900">
            {documentos.length > 0 && <p>Documentos lidos: {documentos.join('; ')}</p>}
            {ausentes.length > 0 && <p><b>Não encontrei:</b> {ausentes.join(', ')}. Preencha abaixo.</p>}
            {alertas.map(a => <p key={a}>• {a}</p>)}
          </div>
        )}

        <div><label className={rotulo}>Nome completo *</label><input className={input} value={nome} onChange={e => setNome(e.target.value)} /></div>
        <div className="grid gap-3 sm:grid-cols-3">
          <div><label className={rotulo}>Nacionalidade *</label><input className={input} placeholder="brasileira" value={nacionalidade} onChange={e => setNacionalidade(e.target.value)} /></div>
          <div><label className={rotulo}>Estado civil *</label><input className={input} placeholder="casada" value={estadoCivil} onChange={e => setEstadoCivil(e.target.value)} /></div>
          <div><label className={rotulo}>Profissão</label><input className={input} placeholder="empresária" value={profissao} onChange={e => setProfissao(e.target.value)} /></div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div><label className={rotulo}>CPF *</label><input className={input} placeholder="000.000.000-00" value={cpf} onChange={e => setCpf(e.target.value)} /></div>
          <div><label className={rotulo}>RG</label><input className={input} value={rg} onChange={e => setRg(e.target.value)} /></div>
        </div>
        <div><label className={rotulo}>Endereço completo, com bairro, cidade/UF e CEP *</label><input className={input} placeholder="Rua Exemplo, nº 10, apto 201, bairro Centro, Belo Horizonte/MG, CEP 30000-000" value={endereco} onChange={e => setEndereco(e.target.value)} /></div>
        <div className="grid gap-3 sm:grid-cols-[1fr_90px]">
          <div><label className={rotulo}>Cidade da assinatura (linha da data; vazio = Belo Horizonte)</label><input className={input} value={cidade} onChange={e => setCidade(e.target.value)} /></div>
          <div><label className={rotulo}>UF</label><input className={input} maxLength={2} value={uf} onChange={e => setUf(e.target.value.toUpperCase())} /></div>
        </div>

        <div className="rounded-lg border border-[#E2DDD8] p-3">
          <p className="mb-2 text-[12px] font-semibold text-[#1B2A4E]">Poderes e processo (opcional)</p>
          <div>
            <label className={rotulo}>Poderes específicos (além dos gerais do modelo)</label>
            <input className={input} placeholder="ex.: assinar acordo e dar quitação" value={poderesEspecificos} onChange={e => setPoderesEspecificos(e.target.value)} />
            {citacao && <p className="mt-1 text-[12px] text-red-700">A procuração nunca leva poder para receber citação. Retire esse trecho.</p>}
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <div><label className={rotulo}>Ação</label><input className={input} placeholder="Ação de Cobrança" value={acao} onChange={e => setAcao(e.target.value)} /></div>
            <div><label className={rotulo}>Autos nº</label><input className={input} value={processo} onChange={e => setProcesso(e.target.value)} /></div>
          </div>
          <div className="mt-3"><label className={rotulo}>Em face de</label><input className={input} value={parteContraria} onChange={e => setParteContraria(e.target.value)} /></div>
        </div>

        {lidoPorIA && (
          <label className="flex items-start gap-2 text-[12px] text-[#1B2A4E]">
            <input type="checkbox" className="mt-0.5" checked={confirmou} onChange={e => setConfirmou(e.target.checked)} />
            Conferi todos os dados com os documentos (a IA pode errar nomes e números).
          </label>
        )}

        {erro && <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-[13px] text-red-700"><AlertTriangle size={15} className="mt-0.5 shrink-0" />{erro}</div>}

        <div className="flex flex-wrap items-center gap-3">
          <button type="button" onClick={gerar} disabled={bloqueado}
            className={cn('flex items-center gap-2 rounded-lg bg-[#1B2A4E] px-4 py-2.5 text-[13px] font-semibold text-white hover:bg-[#25365F]', bloqueado && 'opacity-50')}>
            {gerando ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />} Gerar procuração (PDF)
          </button>
          {faltam.length > 0 && <span className="text-[12px] text-amber-700">Falta: {faltam.join(', ')}</span>}
          {uso && <span className="text-[11px] text-[#7a8899]">Leitura: {uso.entradaTokens.toLocaleString('pt-BR')} tokens lidos, {uso.saidaTokens.toLocaleString('pt-BR')} escritos</span>}
        </div>
      </section>
    </div>
  )
}
