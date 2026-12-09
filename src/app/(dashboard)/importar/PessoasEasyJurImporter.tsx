'use client'

import { useRef, useState } from 'react'
import { AlertCircle, CheckCircle2, Download, FileText, Loader2, ShieldCheck, Upload } from 'lucide-react'
import { decodificarArquivo } from '@/lib/importacao/easyjur-andamentos'
import { lerCsvPessoas, unificar, type PessoaEasyJur } from '@/lib/importacao/easyjur-pessoas'

interface Item { linha: number; id: string; nome: string; classe: string; detalhe: string }
interface Resposta {
  resumo: Record<string, number>
  novosPorTipo: Record<string, number>
  gravado: { inseridos: number; atualizados: number } | null
  itens: Item[]
  error?: string
}

const ROTULOS: Record<string, string> = {
  novo: 'Novos (entram como cadastro novo)',
  completar: 'Já cadastrados: só preenche o que estava vazio',
  ja_completo: 'Já cadastrados e completos (nada a fazer)',
  ambigua: 'Ambíguos (mais de um cadastro com o mesmo nome): não são mexidos',
  orgao_judiciario: 'Órgãos do Judiciário (vara, juízo, juizado, tribunal etc.): não são pessoas, ficam de fora',
}
const ORDEM = ['novo', 'completar', 'ja_completo', 'ambigua', 'orgao_judiciario']
const TIPOS: Record<string, string> = {
  cliente: 'Cliente',
  parte_contraria: 'Parte Contrária',
  comercial: 'Comercial (sem rótulo, juiz, colaborador, outros)',
}
const TAMANHO_PEDACO = 400

function baixarCsv(nome: string, itens: Item[]) {
  const celula = (v: unknown) => '"' + String(v ?? '').replace(/"/g, '""') + '"'
  const linhas = [['linha', 'id_easyjur', 'nome', 'situação', 'detalhe'].join(';')]
  for (const i of itens) linhas.push([i.linha, i.id, i.nome, ROTULOS[i.classe] ?? i.classe, i.detalhe].map(celula).join(';'))
  const url = URL.createObjectURL(new Blob(['﻿' + linhas.join('\r\n')], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = nome
  a.click()
  URL.revokeObjectURL(url)
}

export default function PessoasEasyJurImporter() {
  const entrada = useRef<HTMLInputElement>(null)
  const [pessoas, setPessoas] = useState<PessoaEasyJur[]>([])
  const [info, setInfo] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState<string | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [simulacao, setSimulacao] = useState<{ resumo: Record<string, number>; novosPorTipo: Record<string, number>; itens: Item[] } | null>(null)
  const [gravado, setGravado] = useState<{ inseridos: number; atualizados: number; lote: string } | null>(null)

  async function aoEscolher(files: FileList | null) {
    const arquivo = files?.[0]
    if (!arquivo) return
    setErro(null)
    setSimulacao(null)
    setGravado(null)
    const lidas = lerCsvPessoas(decodificarArquivo(await arquivo.arrayBuffer()))
    if (lidas.length === 0) {
      setPessoas([])
      setInfo(null)
      setErro('"' + arquivo.name + '" não parece um arquivo de pessoas do EasyJur (sem a coluna Nome).')
      return
    }
    const { pessoas: unicas, repetidos } = unificar(lidas)
    setPessoas(unicas)
    setInfo(
      arquivo.name + ': ' + lidas.length.toLocaleString('pt-BR') + ' linhas, ' + unicas.length.toLocaleString('pt-BR') + ' pessoas'
      + (repetidos ? ' (' + repetidos + ' repetidas no arquivo foram unidas)' : ''),
    )
  }

  async function enviar(simular: boolean, lote: string) {
    const resumo: Record<string, number> = {}
    const novosPorTipo: Record<string, number> = {}
    const itens: Item[] = []
    let inseridos = 0
    let atualizados = 0
    const partes = Math.ceil(pessoas.length / TAMANHO_PEDACO)
    for (let i = 0; i < partes; i++) {
      setOcupado((simular ? 'Simulando' : 'Gravando') + ': parte ' + (i + 1) + ' de ' + partes + '…')
      const res = await fetch('/api/importar/pessoas-easyjur', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pessoas: pessoas.slice(i * TAMANHO_PEDACO, (i + 1) * TAMANHO_PEDACO), simular, lote }),
      })
      const dados = (await res.json()) as Resposta
      if (!res.ok) {
        const aviso = !simular && i > 0 ? ' (as partes 1 a ' + i + ' já foram gravadas; rodar de novo não duplica)' : ''
        throw new Error((dados.error ?? 'Erro desconhecido') + aviso)
      }
      for (const [k, v] of Object.entries(dados.resumo)) resumo[k] = (resumo[k] ?? 0) + v
      for (const [k, v] of Object.entries(dados.novosPorTipo)) novosPorTipo[k] = (novosPorTipo[k] ?? 0) + v
      itens.push(...dados.itens)
      inseridos += dados.gravado?.inseridos ?? 0
      atualizados += dados.gravado?.atualizados ?? 0
    }
    return { resumo, novosPorTipo, itens, inseridos, atualizados }
  }

  async function simular() {
    setErro(null)
    setSimulacao(null)
    setGravado(null)
    try {
      const r = await enviar(true, '')
      setSimulacao({ resumo: r.resumo, novosPorTipo: r.novosPorTipo, itens: r.itens })
    } catch (e) {
      setErro((e as Error).message)
    } finally {
      setOcupado(null)
    }
  }

  async function gravar() {
    if (!simulacao) return
    const novos = simulacao.resumo.novo ?? 0
    const completar = simulacao.resumo.completar ?? 0
    const pergunta = 'Gravar ' + novos.toLocaleString('pt-BR') + ' pessoas novas e completar ' + completar.toLocaleString('pt-BR')
      + ' cadastros existentes?\n\nNada do que já está cadastrado é sobrescrito ou apagado: só campos vazios são preenchidos. Todos os novos recebem a etiqueta do lote. Rodar de novo não duplica.'
    if (!window.confirm(pergunta)) return
    setErro(null)
    const d = new Date()
    const dois = (n: number) => String(n).padStart(2, '0')
    const lote = 'importado-easyjur-' + d.getFullYear() + dois(d.getMonth() + 1) + dois(d.getDate())
    try {
      const r = await enviar(false, lote)
      setGravado({ inseridos: r.inseridos, atualizados: r.atualizados, lote })
      setSimulacao(null)
    } catch (e) {
      setErro((e as Error).message)
    } finally {
      setOcupado(null)
    }
  }

  const naoMexidos = simulacao?.itens.filter(i => i.classe === 'ambigua') ?? []
  const orgaos = simulacao?.itens.filter(i => i.classe === 'orgao_judiciario') ?? []

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-[#e5e7eb] bg-white p-5 space-y-3">
        <div className="flex items-start gap-3">
          <ShieldCheck size={18} className="text-[#1D5F60] mt-0.5" />
          <div className="text-[13px] text-[#4b5563] space-y-1">
            <p className="font-semibold text-[#1a1d23]">Pessoas do EasyJur (somente sócios)</p>
            <p>Escolha o arquivo CSV de pessoas exportado do EasyJur. Primeiro o sistema <strong>simula</strong>: compara com os clientes cadastrados e mostra o resultado, sem gravar nada.</p>
            <p>O tipo segue o rótulo do EasyJur: Cliente entra como cliente; Parte Adversa e Advogado Adverso como parte contrária; sem rótulo, juiz, colaborador e outros como comercial (fora da lista de clientes). O rótulo original fica em etiquetas.</p>
            <p>Varas, juízos, juizados, unidades jurisdicionais, tribunais e comarcas <strong>não são pessoas</strong>: ficam de fora da importação.</p>
            <p>Quem já está cadastrado nunca é sobrescrito: só se preenche o que estava vazio.</p>
          </div>
        </div>
        <input ref={entrada} type="file" accept=".csv" className="hidden" onChange={e => aoEscolher(e.target.files)} />
        <button
          onClick={() => entrada.current?.click()}
          disabled={!!ocupado}
          className="inline-flex items-center gap-2 rounded-lg border border-[#e5e7eb] px-3 py-2 text-sm text-[#1a1d23] hover:bg-[#f9fafb] disabled:opacity-50"
        >
          <Upload size={14} /> Escolher arquivo CSV
        </button>
        {info && <p className="text-[12px] text-[#6b7280] flex items-center gap-1.5"><FileText size={12} /> {info}</p>}
        {pessoas.length > 0 && !simulacao && !gravado && (
          <button
            onClick={simular}
            disabled={!!ocupado}
            className="inline-flex items-center gap-2 rounded-lg bg-[#1D5F60] px-4 py-2 text-sm font-medium text-white hover:bg-[#164a4b] disabled:opacity-50"
          >
            {ocupado ? <Loader2 size={14} className="animate-spin" /> : <ShieldCheck size={14} />} Simular (não grava nada)
          </button>
        )}
        {ocupado && <p className="text-[12px] text-[#6b7280]">{ocupado}</p>}
      </div>

      {erro && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-[13px] text-red-700 flex gap-2">
          <AlertCircle size={16} className="mt-0.5 shrink-0" /> <span>{erro}</span>
        </div>
      )}

      {simulacao && (
        <div className="rounded-xl border border-[#e5e7eb] bg-white p-5 space-y-3">
          <p className="text-sm font-semibold text-[#1a1d23]">Resultado da simulação (nada foi gravado)</p>
          <table className="w-full text-[13px]">
            <tbody>
              {ORDEM.filter(k => simulacao.resumo[k]).map(k => (
                <tr key={k} className="border-t border-[#f3f4f6]">
                  <td className="py-1.5 text-[#4b5563]">{ROTULOS[k]}</td>
                  <td className="py-1.5 text-right font-medium text-[#1a1d23]">{simulacao.resumo[k].toLocaleString('pt-BR')}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {Object.keys(simulacao.novosPorTipo).length > 0 && (
            <div className="text-[12px] text-[#4b5563]">
              <p className="font-medium text-[#1a1d23] mb-1">Os novos entram assim:</p>
              <ul className="space-y-0.5">
                {Object.entries(simulacao.novosPorTipo).map(([k, v]) => (
                  <li key={k}>{(TIPOS[k] ?? k) + ': ' + v.toLocaleString('pt-BR')}</li>
                ))}
              </ul>
            </div>
          )}
          <div className="flex gap-2 flex-wrap">
            {orgaos.length > 0 && (
              <button
                onClick={() => baixarCsv('orgaos-do-judiciario-fora-da-importacao.csv', orgaos)}
                className="inline-flex items-center gap-2 rounded-lg border border-[#e5e7eb] px-3 py-2 text-sm hover:bg-[#f9fafb]"
              >
                <Download size={14} /> Baixar a lista dos órgãos que ficam de fora ({orgaos.length})
              </button>
            )}
            {naoMexidos.length > 0 && (
              <button
                onClick={() => baixarCsv('pessoas-nao-mexidas.csv', naoMexidos)}
                className="inline-flex items-center gap-2 rounded-lg border border-[#e5e7eb] px-3 py-2 text-sm hover:bg-[#f9fafb]"
              >
                <Download size={14} /> Baixar a lista dos ambíguos ({naoMexidos.length})
              </button>
            )}
            <button
              onClick={gravar}
              disabled={!!ocupado || ((simulacao.resumo.novo ?? 0) + (simulacao.resumo.completar ?? 0)) === 0}
              className="inline-flex items-center gap-2 rounded-lg bg-[#1D5F60] px-4 py-2 text-sm font-medium text-white hover:bg-[#164a4b] disabled:opacity-40"
            >
              {ocupado ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />} Gravar
            </button>
          </div>
        </div>
      )}

      {gravado && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-[13px] text-emerald-800 space-y-1">
          <p className="font-semibold flex items-center gap-2"><CheckCircle2 size={16} /> Importação concluída</p>
          <p>{gravado.inseridos.toLocaleString('pt-BR')} pessoas novas gravadas; {gravado.atualizados.toLocaleString('pt-BR')} cadastros completados.</p>
          <p className="text-[12px]">Etiqueta do lote: {gravado.lote} (permite achar e desfazer só esta importação).</p>
        </div>
      )}
    </div>
  )
}
