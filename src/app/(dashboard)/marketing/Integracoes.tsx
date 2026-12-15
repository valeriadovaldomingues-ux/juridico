'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Download, FileUp, Printer } from 'lucide-react'
import type { Campanha, Canal, Investimento } from '@/lib/marketing/tipos'
import { INTEGRACOES, ROTULO_STATUS_INTEGRACAO } from '@/lib/marketing/integracoes'
import { paraCsv } from '@/lib/marketing/exportar'
import { formatarBRL, formatarDataISO, ROTULO_STATUS_CAMPANHA } from '@/lib/marketing/formato'
import { jsonInit, requisitar } from '@/lib/marketing/cliente-http'
import type { LinhaPlanejada } from '@/lib/marketing/importacao'
import { BOTAO_PRIMARIO, BOTAO_SECUNDARIO, CARTAO } from './visual'
import { baixarCsv } from './baixar'

type Resumo = { ok: number; duplicadas: number; erros: number; totalAGravar: number }
type Simulado = { linhas: LinhaPlanejada[]; resumo: Resumo }

/** Excel brasileiro costuma salvar CSV em Windows-1252; tenta UTF-8 estrito e cai para ele. */
async function lerArquivo(arquivo: File): Promise<string> {
  const bytes = await arquivo.arrayBuffer()
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes) } catch { return new TextDecoder('windows-1252').decode(bytes) }
}

export default function Integracoes({ canais, campanhas, investimentos }: { canais: Canal[]; campanhas: Campanha[]; investimentos: Investimento[] }) {
  const router = useRouter()
  const [csv, setCsv] = useState<string | null>(null)
  const [nomeArquivo, setNomeArquivo] = useState('')
  const [simulado, setSimulado] = useState<Simulado | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const nomeCanal = (id: string) => canais.find(c => c.id === id)?.nome ?? ''
  const nomeCamp = (id: string | null) => campanhas.find(c => c.id === id)?.nome ?? ''

  async function escolher(arquivo: File | undefined) {
    setErro(null); setMsg(null); setSimulado(null)
    if (!arquivo) return
    if (arquivo.size > 2_000_000) { setErro('Arquivo grande demais (máximo 2 MB).'); return }
    setNomeArquivo(arquivo.name)
    const texto = await lerArquivo(arquivo)
    setCsv(texto)
    await chamar(texto, 'simular')
  }

  async function chamar(texto: string, modo: 'simular' | 'gravar') {
    setErro(null); setOcupado(true)
    try {
      const r = await requisitar<Simulado & { gravado?: boolean; gravadas?: number }>('/api/marketing/importar', jsonInit('POST', { csv: texto, modo }))
      if (modo === 'gravar') { setMsg(`${r.gravadas} lançamento(s) gravado(s). Eles entram como "informado": a validação do financeiro continua sendo um passo à parte.`); setSimulado(null); setCsv(null); router.refresh() }
      else setSimulado({ linhas: r.linhas, resumo: r.resumo })
    } catch (e) { setErro(e instanceof Error ? e.message : 'Não foi possível processar o arquivo.'); setSimulado(null) } finally { setOcupado(false) }
  }

  function exportarCampanhas() {
    baixarCsv('campanhas.csv', paraCsv([
      { titulo: 'Campanha', valor: (c: Campanha) => c.nome },
      { titulo: 'Canal', valor: c => nomeCanal(c.canal_id) },
      { titulo: 'Situação', valor: c => ROTULO_STATUS_CAMPANHA[c.status] ?? c.status },
      { titulo: 'Serviço jurídico', valor: c => c.servico_juridico },
      { titulo: 'Impressões', valor: c => c.impressoes }, { titulo: 'Alcance', valor: c => c.alcance }, { titulo: 'Cliques', valor: c => c.cliques },
      { titulo: 'Leads', valor: c => c.leads }, { titulo: 'Leads qualificados', valor: c => c.leads_qualificados }, { titulo: 'Reuniões', valor: c => c.reunioes },
      { titulo: 'Propostas', valor: c => c.propostas }, { titulo: 'Contratos', valor: c => c.contratos }, { titulo: 'Receita atribuída', valor: c => c.receita_gerada },
      { titulo: 'Última atualização', valor: c => c.metricas_atualizadas_em },
    ], campanhas))
  }
  function exportarInvestimentos() {
    baixarCsv('investimentos.csv', paraCsv([
      { titulo: 'Data', valor: (i: Investimento) => formatarDataISO(i.data) },
      { titulo: 'Campanha', valor: i => nomeCamp(i.campanha_id) },
      { titulo: 'Canal', valor: i => nomeCanal(i.canal_id) },
      { titulo: 'Valor', valor: i => i.valor },
      { titulo: 'Situação', valor: i => i.situacao },
      { titulo: 'Fonte', valor: i => i.fonte },
      { titulo: 'Descrição', valor: i => i.descricao },
    ], investimentos))
  }

  return (
    <div className="flex flex-col gap-6">
      <section className={`${CARTAO} px-5 py-4`}>
        <h2 className="text-[14px] font-semibold">Importar gastos por planilha (CSV)</h2>
        <p className="mt-1 text-[12px] text-[var(--color-ink-3)]">
          Colunas: <strong>campanha</strong>, <strong>data</strong> e <strong>valor</strong> (ou valor_investido). Datas AAAA-MM-DD ou DD/MM/AAAA; valores como 1.234,56. A campanha já precisa estar cadastrada.
          Primeiro o sistema <strong>simula</strong> e mostra o que entraria; só grava depois da sua confirmação. Célula de valor vazia vira erro, nunca zero. Para Excel (.xlsx): salve como “CSV” antes.
        </p>
        <label className={`${BOTAO_SECUNDARIO} mt-3 cursor-pointer`}>
          <FileUp size={14} /> Escolher arquivo
          <input type="file" accept=".csv,text/csv" className="sr-only" onChange={e => void escolher(e.target.files?.[0])} />
        </label>
        {nomeArquivo && <span className="ml-3 text-[12px] text-[var(--color-ink-3)]">{nomeArquivo}</span>}
        {erro && <p role="alert" className="mt-3 rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-[12.5px] text-red-700">{erro}</p>}
        {msg && <p className="mt-3 rounded-xl bg-green-50 border border-green-200 px-3 py-2 text-[12.5px] text-green-800">{msg}</p>}

        {simulado && (
          <div className="mt-4">
            <p className="text-[12.5px] text-[var(--color-ink-2)]">
              Simulação: <strong>{simulado.resumo.ok}</strong> a gravar ({formatarBRL(simulado.resumo.totalAGravar)}), <strong>{simulado.resumo.duplicadas}</strong> duplicada(s) ignorada(s), <strong>{simulado.resumo.erros}</strong> com erro (não serão gravadas).
            </p>
            <div className="mt-2 max-h-72 overflow-auto rounded-xl border border-[var(--color-border)]">
              <table className="w-full text-[12px]">
                <thead className="sticky top-0 bg-[var(--color-surface-warm)]"><tr className="text-left text-[10.5px] uppercase tracking-[0.08em] text-[var(--color-ink-3)]">
                  <th className="px-3 py-2">Linha</th><th className="px-3 py-2">Campanha</th><th className="px-3 py-2">Data</th><th className="px-3 py-2">Valor</th><th className="px-3 py-2">Situação</th>
                </tr></thead>
                <tbody>{simulado.linhas.map(l => (
                  <tr key={l.numero} className="border-t border-[var(--color-border)]">
                    <td className="px-3 py-1.5">{l.numero}</td><td className="px-3 py-1.5">{l.campanha || '—'}</td>
                    <td className="px-3 py-1.5">{l.data ? formatarDataISO(l.data) : '—'}</td><td className="px-3 py-1.5">{l.valor === null ? '—' : formatarBRL(l.valor)}</td>
                    <td className="px-3 py-1.5" style={{ color: l.status === 'ok' ? '#059669' : l.status === 'duplicada' ? '#b45309' : '#dc2626' }}>{l.status === 'ok' ? 'Será gravada' : l.motivo}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
            <div className="mt-3 flex justify-end gap-2">
              <button className={BOTAO_SECUNDARIO} onClick={() => { setSimulado(null); setCsv(null); setNomeArquivo('') }}>Cancelar</button>
              <button className={BOTAO_PRIMARIO} disabled={ocupado || simulado.resumo.ok === 0 || !csv} onClick={() => csv && void chamar(csv, 'gravar')}>
                {ocupado ? 'Gravando…' : `Confirmar e gravar ${simulado.resumo.ok} lançamento(s)`}
              </button>
            </div>
          </div>
        )}
      </section>

      <section className={`${CARTAO} px-5 py-4`}>
        <h2 className="text-[14px] font-semibold">Relatórios e exportações</h2>
        <p className="mt-1 text-[12px] text-[var(--color-ink-3)]">CSV abre direto no Excel em português. Dado não informado sai em branco, nunca como zero. Para PDF, use “Imprimir” e escolha “Salvar como PDF”.</p>
        <div className="mt-3 flex gap-2 flex-wrap">
          <button className={BOTAO_SECUNDARIO} onClick={exportarCampanhas}><Download size={14} /> Campanhas (CSV)</button>
          <button className={BOTAO_SECUNDARIO} onClick={exportarInvestimentos}><Download size={14} /> Investimentos (CSV)</button>
          <button className={BOTAO_SECUNDARIO} onClick={() => window.print()}><Printer size={14} /> Imprimir / salvar em PDF</button>
        </div>
        <p className="mt-2 text-[11.5px] text-[var(--color-ink-3)]">O funil e as análises de perdas e áreas têm o próprio botão de CSV nas suas abas.</p>
      </section>

      <section>
        <h2 className="mb-2 text-[14px] font-semibold">Integrações com plataformas</h2>
        <p className="mb-3 text-[12px] text-[var(--color-ink-3)]">
          Nenhuma plataforma está conectada ainda. Conectar exige credenciais da conta de anúncios, que ficam guardadas no servidor (nunca no navegador). Os dados informados à mão e por CSV continuam valendo, e são sempre identificados como tal.
        </p>
        <div className="grid md:grid-cols-2 gap-3">
          {INTEGRACOES.map(i => (
            <div key={i.id} className={`${CARTAO} px-4 py-3.5`}>
              <div className="flex items-start justify-between gap-2">
                <p className="text-[13px] font-semibold">{i.nome}</p>
                <span className="shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-medium" style={{ background: i.status === 'ativa' ? '#dcfce7' : i.status === 'nao_verificada' ? '#fef3c7' : '#f1f5f9', color: i.status === 'ativa' ? '#166534' : i.status === 'nao_verificada' ? '#92400e' : '#475569' }}>{ROTULO_STATUS_INTEGRACAO[i.status]}</span>
              </div>
              <p className="mt-1.5 text-[12px] text-[var(--color-ink-2)]">{i.traria}</p>
              <p className="mt-1.5 text-[11.5px] text-[var(--color-ink-3)]"><strong>O que é preciso:</strong> {i.credenciais}</p>
              {i.observacao && <p className="mt-1 text-[11.5px] text-[var(--color-ink-3)]">{i.observacao}</p>}
            </div>
          ))}
        </div>
      </section>
    </div>
  )
}
