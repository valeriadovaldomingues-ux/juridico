'use client'

import { useRef, useState } from 'react'
import { AlertCircle, CheckCircle2, Download, FileText, Loader2, ShieldCheck, Upload } from 'lucide-react'
import { decodificarArquivo, lerCsvEasyJur, type LinhaEasyJur } from '@/lib/importacao/easyjur-andamentos'

interface Item { arquivo: string; linha: number; id: string; classe: string; detalhe: string; processo: string; data: string | null; tipo: string; existenteId: string | null }
interface Resposta { resumo: Record<string, number>; gravado: { inseridos: number; revisao: number } | null; colunasProntas: boolean; itens: Item[]; error?: string }

const ROTULOS: Record<string, string> = {
  duplicada_confirmada: 'Já existem (mesmo processo, data e texto)',
  ja_importado: 'Já importados antes (mesmo ID do EasyJur)',
  novo: 'Novos',
  novo_sem_texto: 'Novos, só com tipo e data',
  duvidosa: 'Dúvida: vão para revisão, não entram sozinhos',
  sem_vinculo: 'Processo não cadastrado: vão para revisão',
  sem_andamento: 'Sem andamento no arquivo (nada a importar)',
}
const ORDEM = ['duplicada_confirmada', 'ja_importado', 'novo', 'novo_sem_texto', 'duvidosa', 'sem_vinculo', 'sem_andamento']

const TAMANHO_PEDACO = 1000

/** Corta a lista em pedaços sem separar os andamentos de um mesmo processo. */
function cortarPorProcesso(linhas: LinhaEasyJur[]): LinhaEasyJur[][] {
  const chave = (l: LinhaEasyJur) => l.processo.replace(/\D/g, '') || l.processo
  const ordenadas = [...linhas].sort((a, b) => (chave(a) < chave(b) ? -1 : chave(a) > chave(b) ? 1 : 0))
  const pedacos: LinhaEasyJur[][] = []
  let atual: LinhaEasyJur[] = []
  for (let i = 0; i < ordenadas.length; i++) {
    atual.push(ordenadas[i])
    const proximo = ordenadas[i + 1]
    const fimDoProcesso = !proximo || chave(proximo) !== chave(ordenadas[i])
    if (fimDoProcesso && atual.length >= TAMANHO_PEDACO) { pedacos.push(atual); atual = [] }
  }
  if (atual.length) pedacos.push(atual)
  return pedacos
}

function baixarCsv(nome: string, itens: Item[]) {
  const celula = (v: unknown) => '"' + String(v ?? '').replace(/"/g, '""') + '"'
  const linhas = [['arquivo', 'linha', 'id_easyjur', 'processo', 'data', 'tipo', 'situação', 'detalhe'].join(';')]
  for (const i of itens) linhas.push([i.arquivo, i.linha, i.id, i.processo, i.data, i.tipo, ROTULOS[i.classe] ?? i.classe, i.detalhe].map(celula).join(';'))
  const url = URL.createObjectURL(new Blob(['﻿' + linhas.join('\r\n')], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = nome
  a.click()
  URL.revokeObjectURL(url)
}

export default function AndamentosEasyJurImporter() {
  const entrada = useRef<HTMLInputElement>(null)
  const [linhas, setLinhas] = useState<LinhaEasyJur[]>([])
  const [nomes, setNomes] = useState<string[]>([])
  const [ocupado, setOcupado] = useState<string | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [simulacao, setSimulacao] = useState<{ resumo: Record<string, number>; itens: Item[]; colunasProntas: boolean } | null>(null)
  const [gravado, setGravado] = useState<{ inseridos: number; revisao: number; lote: string } | null>(null)

  async function aoEscolher(files: FileList | null) {
    if (!files?.length) return
    setErro(null)
    setSimulacao(null)
    setGravado(null)
    const todas: LinhaEasyJur[] = []
    const lidos: string[] = []
    for (const f of Array.from(files)) {
      const texto = decodificarArquivo(await f.arrayBuffer())
      const rotulo = f.name.replace(/\.csv$/i, '')
      const l = lerCsvEasyJur(texto, rotulo)
      if (l.length === 0 || !l.some(x => x.id)) {
        setErro('"' + f.name + '" não parece um arquivo de andamentos do EasyJur (sem a coluna ID).')
        return
      }
      todas.push(...l)
      lidos.push(f.name + ' (' + l.length.toLocaleString('pt-BR') + ' linhas)')
    }
    setLinhas(todas)
    setNomes(lidos)
  }

  async function enviar(simular: boolean, lote: string) {
    const resumo: Record<string, number> = {}
    const itens: Item[] = []
    let inseridos = 0
    let revisao = 0
    let colunasProntas = true
    const pedacos = cortarPorProcesso(linhas)
    for (let i = 0; i < pedacos.length; i++) {
      setOcupado((simular ? 'Simulando' : 'Gravando') + ': parte ' + (i + 1) + ' de ' + pedacos.length + '…')
      const res = await fetch('/api/importar/andamentos-easyjur', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ linhas: pedacos[i], simular, lote }),
      })
      const dados = (await res.json()) as Resposta
      if (!res.ok) {
        const aviso = !simular && i > 0 ? ' (as partes 1 a ' + i + ' já foram gravadas; rodar de novo não duplica)' : ''
        throw new Error((dados.error ?? 'Erro desconhecido') + aviso)
      }
      for (const [k, v] of Object.entries(dados.resumo)) resumo[k] = (resumo[k] ?? 0) + v
      itens.push(...dados.itens)
      colunasProntas = colunasProntas && dados.colunasProntas
      inseridos += dados.gravado?.inseridos ?? 0
      revisao += dados.gravado?.revisao ?? 0
    }
    return { resumo, itens, colunasProntas, inseridos, revisao }
  }

  async function simular() {
    setErro(null)
    setSimulacao(null)
    setGravado(null)
    try {
      const r = await enviar(true, '')
      setSimulacao({ resumo: r.resumo, itens: r.itens, colunasProntas: r.colunasProntas })
    } catch (e) {
      setErro((e as Error).message)
    } finally {
      setOcupado(null)
    }
  }

  async function gravar() {
    if (!simulacao) return
    const novos = (simulacao.resumo.novo ?? 0) + (simulacao.resumo.novo_sem_texto ?? 0)
    const pergunta = 'Gravar ' + novos.toLocaleString('pt-BR') + ' andamentos novos?\n\nNenhum andamento existente será alterado ou apagado. Dúvidas e registros sem processo vão para a fila de revisão. Rodar de novo não duplica.'
    if (!window.confirm(pergunta)) return
    setErro(null)
    const d = new Date()
    const dois = (n: number) => String(n).padStart(2, '0')
    const lote = 'easyjur-' + d.getFullYear() + '-' + dois(d.getMonth() + 1) + '-' + dois(d.getDate()) + '-' + d.getHours() + dois(d.getMinutes())
    try {
      const r = await enviar(false, lote)
      setGravado({ inseridos: r.inseridos, revisao: r.revisao, lote })
      setSimulacao(null)
    } catch (e) {
      setErro((e as Error).message)
    } finally {
      setOcupado(null)
    }
  }

  const revisaveis = simulacao?.itens.filter(i => i.classe === 'duvidosa' || i.classe === 'sem_vinculo') ?? []
  const totalNovos = (simulacao?.resumo.novo ?? 0) + (simulacao?.resumo.novo_sem_texto ?? 0)

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-[#e5e7eb] bg-white p-5 space-y-3">
        <div className="flex items-start gap-3">
          <ShieldCheck size={18} className="text-[#1D5F60] mt-0.5" />
          <div className="text-[13px] text-[#4b5563] space-y-1">
            <p className="font-semibold text-[#1a1d23]">Andamentos do EasyJur (somente sócios)</p>
            <p>Escolha os arquivos CSV exportados do EasyJur (pode ser mais de um). Primeiro o sistema <strong>simula</strong>: compara com o que já existe e mostra o resultado, sem gravar nada.</p>
            <p>Só entram os andamentos que não existem. Nada do que já está no sistema é alterado ou apagado, e o texto vem exatamente como no EasyJur.</p>
          </div>
        </div>
        <input ref={entrada} type="file" accept=".csv" multiple className="hidden" onChange={e => aoEscolher(e.target.files)} />
        <button
          onClick={() => entrada.current?.click()}
          disabled={!!ocupado}
          className="inline-flex items-center gap-2 rounded-lg border border-[#e5e7eb] px-3 py-2 text-sm text-[#1a1d23] hover:bg-[#f9fafb] disabled:opacity-50"
        >
          <Upload size={14} /> Escolher arquivos CSV
        </button>
        {nomes.length > 0 && (
          <ul className="text-[12px] text-[#6b7280] space-y-0.5">
            {nomes.map(n => <li key={n} className="flex items-center gap-1.5"><FileText size={12} /> {n}</li>)}
          </ul>
        )}
        {linhas.length > 0 && !simulacao && !gravado && (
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
          {!simulacao.colunasProntas && (
            <p className="text-[12px] text-amber-700 bg-amber-50 rounded-lg p-3">
              O banco ainda não tem as colunas do EasyJur: a simulação funciona, mas a gravação só é liberada depois que a migração for aplicada.
            </p>
          )}
          <div className="flex gap-2 flex-wrap">
            {revisaveis.length > 0 && (
              <button
                onClick={() => baixarCsv('andamentos-para-revisao.csv', revisaveis)}
                className="inline-flex items-center gap-2 rounded-lg border border-[#e5e7eb] px-3 py-2 text-sm hover:bg-[#f9fafb]"
              >
                <Download size={14} /> Baixar a lista para revisão ({revisaveis.length})
              </button>
            )}
            <button
              onClick={gravar}
              disabled={!!ocupado || !simulacao.colunasProntas || totalNovos === 0}
              className="inline-flex items-center gap-2 rounded-lg bg-[#1D5F60] px-4 py-2 text-sm font-medium text-white hover:bg-[#164a4b] disabled:opacity-40"
            >
              {ocupado ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />} Gravar os novos
            </button>
          </div>
        </div>
      )}

      {gravado && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-[13px] text-emerald-800 space-y-1">
          <p className="font-semibold flex items-center gap-2"><CheckCircle2 size={16} /> Importação concluída</p>
          <p>{gravado.inseridos.toLocaleString('pt-BR')} andamentos gravados; {gravado.revisao.toLocaleString('pt-BR')} registros na fila de revisão.</p>
          <p className="text-[12px]">Lote: {gravado.lote} (guarde este código: ele permite desfazer só esta importação).</p>
        </div>
      )}
    </div>
  )
}
