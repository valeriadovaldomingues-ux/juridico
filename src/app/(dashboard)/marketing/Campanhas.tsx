'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Plus, X } from 'lucide-react'
import type { Campanha, Investimento } from '@/lib/marketing/tipos'
import { investimentoDaCampanha } from '@/lib/marketing/painel'
import { formatarBRL, formatarDataHora, formatarDataISO, lerInteiro, lerValorBR, ROTULO_STATUS_CAMPANHA } from '@/lib/marketing/formato'
import { jsonInit, requisitar } from '@/lib/marketing/cliente-http'
import { STATUS_CAMPANHA } from '@/lib/marketing/validacao'
import { CHECKLIST, situacaoConformidade } from '@/lib/marketing/conformidade'
import { BOTAO_PRIMARIO, BOTAO_SECUNDARIO, CARTAO, INPUT_CLASSE, ROTULO_CLASSE } from './visual'
import type { MarketingProps } from './MarketingPage'

const METRICAS_INT: Array<[keyof Campanha & string, string]> = [
  ['impressoes', 'Impressões'], ['alcance', 'Alcance'], ['cliques', 'Cliques'], ['leads', 'Leads'],
  ['leads_qualificados', 'Leads qualificados'], ['reunioes', 'Reuniões'], ['propostas', 'Propostas'], ['contratos', 'Contratos'],
]
const METRICAS_BRL: Array<[keyof Campanha & string, string]> = [
  ['receita_gerada', 'Receita gerada (R$)'], ['orcamento_diario', 'Orçamento diário (R$)'], ['orcamento_total', 'Orçamento total aprovado (R$)'],
]
const TEXTOS: Array<[keyof Campanha & string, string]> = [
  ['objetivo', 'Objetivo'], ['servico_juridico', 'Serviço jurídico anunciado'], ['publico_alvo', 'Público-alvo'],
  ['regiao', 'Região geográfica'], ['agencia_prestador', 'Agência ou prestador'], ['criativos', 'Criativos e materiais'],
  ['link_plataforma', 'Link da campanha na plataforma'], ['observacoes', 'Observações'],
]

function formDe(c: Campanha | null, canalPadrao: string): { campos: Record<string, string>; naoAplicavel: Set<string> } {
  const campos: Record<string, string> = {
    nome: c?.nome ?? '', canal_id: c?.canal_id ?? canalPadrao, status: c?.status ?? 'em_planejamento',
    responsavel_id: c?.responsavel_id ?? '', data_inicio: c?.data_inicio ?? '', data_prevista_fim: c?.data_prevista_fim ?? '',
  }
  for (const [k] of TEXTOS) campos[k] = (c?.[k] as string | null) ?? ''
  for (const [k] of [...METRICAS_INT, ...METRICAS_BRL]) {
    const v = c?.[k] as number | null | undefined
    campos[k] = v === null || v === undefined ? '' : String(v).replace('.', ',')
  }
  return { campos, naoAplicavel: new Set(c?.nao_aplicavel ?? []) }
}

export default function Campanhas({ canais, campanhas, investimentos, perfis, nomeCanal }: MarketingProps & { nomeCanal: (id: string) => string; hoje: Date }) {
  const router = useRouter()
  const [aberta, setAberta] = useState<Campanha | null | undefined>(undefined) // undefined fechado · null nova
  const [filtroStatus, setFiltroStatus] = useState('')
  const lista = useMemo(() => campanhas.filter(c => !filtroStatus || c.status === filtroStatus), [campanhas, filtroStatus])

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <select className="border border-[var(--color-border)] rounded-xl px-3 py-2 text-xs bg-white" value={filtroStatus} onChange={e => setFiltroStatus(e.target.value)} aria-label="Filtrar por situação">
          <option value="">Todas as situações</option>
          {STATUS_CAMPANHA.map(s => <option key={s} value={s}>{ROTULO_STATUS_CAMPANHA[s]}</option>)}
        </select>
        <button className={BOTAO_PRIMARIO} onClick={() => setAberta(null)}><Plus size={15} /> Nova campanha</button>
      </div>

      <div className={`${CARTAO} overflow-x-auto`}>
        <table className="w-full text-[12.5px]">
          <thead>
            <tr className="text-left text-[10.5px] uppercase tracking-[0.08em] text-[var(--color-ink-3)] border-b border-[var(--color-border)]">
              <th className="px-4 py-2.5">Campanha</th><th className="px-3 py-2.5">Canal</th><th className="px-3 py-2.5">Situação</th>
              <th className="px-3 py-2.5">Investido</th><th className="px-3 py-2.5">Leads</th><th className="px-3 py-2.5">Contratos</th><th className="px-3 py-2.5">Atualizado</th>
            </tr>
          </thead>
          <tbody>
            {lista.length === 0 && <tr><td colSpan={7} className="px-4 py-6 text-center text-[var(--color-ink-3)]">Nenhuma campanha{filtroStatus ? ' nesta situação' : ' cadastrada ainda'}.</td></tr>}
            {lista.map(c => {
              const inv = investimentoDaCampanha(investimentos, c.id)
              const nao = (v: number | null, campo: string) => c.nao_aplicavel.includes(campo) ? <span className="italic text-[var(--color-ink-3)]">Não se aplica</span> : v === null ? <span className="italic text-[var(--color-ink-3)]">Não informado</span> : v
              return (
                <tr key={c.id} onClick={() => setAberta(c)} className="border-b border-[var(--color-border)] last:border-0 hover:bg-[var(--color-surface-warm)] cursor-pointer">
                  <td className="px-4 py-2.5 font-medium">{c.nome}</td>
                  <td className="px-3 py-2.5">{nomeCanal(c.canal_id)}</td>
                  <td className="px-3 py-2.5">{ROTULO_STATUS_CAMPANHA[c.status] ?? c.status}</td>
                  <td className="px-3 py-2.5">{inv.valor === null ? <span className="italic text-[var(--color-ink-3)]">Não informado</span> : formatarBRL(inv.valor)}</td>
                  <td className="px-3 py-2.5">{nao(c.leads, 'leads')}</td>
                  <td className="px-3 py-2.5">{nao(c.contratos, 'contratos')}</td>
                  <td className="px-3 py-2.5 text-[var(--color-ink-3)]">{c.metricas_atualizadas_em ? formatarDataHora(c.metricas_atualizadas_em) : 'nunca'}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {aberta !== undefined && (
        <CampanhaModal
          campanha={aberta} canais={canais} perfis={perfis} nomeCanal={nomeCanal}
          investimentos={aberta ? investimentos.filter(i => i.campanha_id === aberta.id) : []}
          onFechar={() => setAberta(undefined)}
          onSalvo={() => { setAberta(undefined); router.refresh() }}
          onAtualizar={() => router.refresh()}
        />
      )}
    </div>
  )
}

function CampanhaModal({ campanha, canais, perfis, nomeCanal, investimentos, onFechar, onSalvo, onAtualizar }: {
  campanha: Campanha | null
  canais: MarketingProps['canais']
  perfis: MarketingProps['perfis']
  nomeCanal: (id: string) => string
  investimentos: Investimento[]
  onFechar: () => void
  onSalvo: () => void
  onAtualizar: () => void
}) {
  const inicial = useMemo(() => formDe(campanha, canais[0]?.id ?? ''), [campanha, canais])
  const [campos, setCampos] = useState(inicial.campos)
  const [naoAplicavel, setNaoAplicavel] = useState(inicial.naoAplicavel)
  const [erro, setErro] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const set = (k: string, v: string) => setCampos(p => ({ ...p, [k]: v }))

  async function salvar() {
    setErro(null)
    const corpo: Record<string, unknown> = {
      nome: campos.nome, canal_id: campos.canal_id, status: campos.status,
      responsavel_id: campos.responsavel_id || null,
      data_inicio: campos.data_inicio || null, data_prevista_fim: campos.data_prevista_fim || null,
      nao_aplicavel: [...naoAplicavel],
    }
    for (const [k] of TEXTOS) corpo[k] = campos[k].trim() || null
    for (const [k, rotulo] of METRICAS_INT) {
      const v = naoAplicavel.has(k) ? null : lerInteiro(campos[k])
      if (Number.isNaN(v)) { setErro(`"${rotulo}": digite um número inteiro (ou deixe vazio se não souber).`); return }
      corpo[k] = v
    }
    for (const [k, rotulo] of METRICAS_BRL) {
      const v = naoAplicavel.has(k) ? null : lerValorBR(campos[k])
      if (Number.isNaN(v) || (v !== null && v < 0)) { setErro(`"${rotulo}": digite um valor válido (ou deixe vazio se não souber).`); return }
      corpo[k] = v
    }
    setOcupado(true)
    try {
      await requisitar(campanha ? `/api/marketing/campanhas/${campanha.id}` : '/api/marketing/campanhas', jsonInit(campanha ? 'PATCH' : 'POST', corpo))
      onSalvo()
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível salvar.')
    } finally { setOcupado(false) }
  }

  const alternarNA = (k: string) => setNaoAplicavel(p => { const n = new Set(p); if (n.has(k)) n.delete(k); else n.add(k); return n })

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4" role="dialog" aria-modal="true" aria-label={campanha ? 'Editar campanha' : 'Nova campanha'}>
      <div className="my-6 w-full max-w-3xl rounded-2xl bg-[var(--color-surface)] border border-[var(--color-border)] shadow-xl">
        <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--color-border)]">
          <h2 className="font-brand text-[22px] font-semibold">{campanha ? campanha.nome : 'Nova campanha'}</h2>
          <button onClick={onFechar} aria-label="Fechar"><X size={18} /></button>
        </div>
        <div className="px-5 py-4 flex flex-col gap-4">
          <div className="grid md:grid-cols-3 gap-3">
            <div className="md:col-span-2"><label className={ROTULO_CLASSE}>Nome da campanha</label><input className={INPUT_CLASSE} value={campos.nome} onChange={e => set('nome', e.target.value)} /></div>
            <div><label className={ROTULO_CLASSE}>Situação</label>
              <select className={INPUT_CLASSE} value={campos.status} onChange={e => set('status', e.target.value)}>
                {STATUS_CAMPANHA.map(s => <option key={s} value={s}>{ROTULO_STATUS_CAMPANHA[s]}</option>)}
              </select></div>
            <div><label className={ROTULO_CLASSE}>Canal / plataforma</label>
              <select className={INPUT_CLASSE} value={campos.canal_id} onChange={e => set('canal_id', e.target.value)}>
                {canais.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
              </select></div>
            <div><label className={ROTULO_CLASSE}>Responsável</label>
              <select className={INPUT_CLASSE} value={campos.responsavel_id} onChange={e => set('responsavel_id', e.target.value)}>
                <option value="">Não definido</option>
                {perfis.map(p => <option key={p.id} value={p.id}>{p.nome}</option>)}
              </select></div>
            <div className="grid grid-cols-2 gap-2">
              <div><label className={ROTULO_CLASSE}>Início</label><input type="date" className={INPUT_CLASSE} value={campos.data_inicio} onChange={e => set('data_inicio', e.target.value)} /></div>
              <div><label className={ROTULO_CLASSE}>Fim previsto</label><input type="date" className={INPUT_CLASSE} value={campos.data_prevista_fim} onChange={e => set('data_prevista_fim', e.target.value)} /></div>
            </div>
          </div>

          <div className="grid md:grid-cols-2 gap-3">
            {TEXTOS.map(([k, rotulo]) => (
              <div key={k} className={k === 'observacoes' || k === 'link_plataforma' ? 'md:col-span-2' : ''}>
                <label className={ROTULO_CLASSE}>{rotulo}</label>
                <input className={INPUT_CLASSE} value={campos[k]} onChange={e => set(k, e.target.value)} />
              </div>
            ))}
          </div>

          <div>
            <p className="text-[12px] font-semibold text-[var(--color-ink)]">Resultados</p>
            <p className="mb-2 text-[11.5px] text-[var(--color-ink-3)]">Deixe vazio o que ainda não foi informado. Digite 0 só se o resultado realmente foi zero. Marque “não se aplica” quando o campo não faz sentido nesta campanha.</p>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              {[...METRICAS_INT, ...METRICAS_BRL].map(([k, rotulo]) => (
                <div key={k}>
                  <label className={ROTULO_CLASSE}>{rotulo}</label>
                  <input className={INPUT_CLASSE} inputMode="decimal" value={naoAplicavel.has(k) ? '' : campos[k]} disabled={naoAplicavel.has(k)} placeholder={naoAplicavel.has(k) ? 'não se aplica' : 'não informado'} onChange={e => set(k, e.target.value)} />
                  <label className="mt-1 flex items-center gap-1.5 text-[11px] text-[var(--color-ink-3)]"><input type="checkbox" checked={naoAplicavel.has(k)} onChange={() => alternarNA(k)} /> não se aplica</label>
                </div>
              ))}
            </div>
            {campanha && <p className="mt-2 text-[11px] text-[var(--color-ink-3)]">Última atualização de resultados: {campanha.metricas_atualizadas_em ? `${formatarDataHora(campanha.metricas_atualizadas_em)} (fonte: ${campanha.metricas_fonte === 'importado_oficial' ? 'importado de fonte oficial' : 'inserido manualmente'})` : 'nunca'}.</p>}
          </div>

          {erro && <p role="alert" className="rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-[12.5px] text-red-700">{erro}</p>}
          <div className="flex justify-end gap-2">
            <button className={BOTAO_SECUNDARIO} onClick={onFechar}>Cancelar</button>
            <button className={BOTAO_PRIMARIO} onClick={salvar} disabled={ocupado}>{ocupado ? 'Salvando…' : 'Salvar'}</button>
          </div>

          {campanha && <Conformidade campanha={campanha} perfis={perfis} onAtualizar={onAtualizar} />}
          {campanha && <Gastos campanha={campanha} investimentos={investimentos} nomeCanal={nomeCanal} onAtualizar={onAtualizar} />}
        </div>
      </div>
    </div>
  )
}

function Gastos({ campanha, investimentos, nomeCanal, onAtualizar }: { campanha: Campanha; investimentos: Investimento[]; nomeCanal: (id: string) => string; onAtualizar: () => void }) {
  const [data, setData] = useState('')
  const [valor, setValor] = useState('')
  const [descricao, setDescricao] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)

  async function registrar() {
    setErro(null)
    const v = lerValorBR(valor)
    if (v === null || Number.isNaN(v) || v < 0) { setErro('Digite o valor do gasto (zero ou mais).'); return }
    if (!data) { setErro('Informe a data do gasto.'); return }
    setOcupado(true)
    try {
      await requisitar('/api/marketing/investimentos', jsonInit('POST', { canal_id: campanha.canal_id, campanha_id: campanha.id, data, valor: v, descricao: descricao || null }))
      setData(''); setValor(''); setDescricao(''); onAtualizar()
    } catch (e) { setErro(e instanceof Error ? e.message : 'Não foi possível registrar.') } finally { setOcupado(false) }
  }

  async function agir(id: string, corpo: Record<string, unknown>) {
    setErro(null)
    try { await requisitar(`/api/marketing/investimentos/${id}`, jsonInit('PATCH', corpo)); onAtualizar() }
    catch (e) { setErro(e instanceof Error ? e.message : 'Não foi possível atualizar.') }
  }

  return (
    <div className="border-t border-[var(--color-border)] pt-4">
      <p className="text-[12px] font-semibold text-[var(--color-ink)]">Gastos registrados em {nomeCanal(campanha.canal_id)}</p>
      <p className="mb-2 text-[11.5px] text-[var(--color-ink-3)]">Cada gasto é uma linha e não se apaga: se houver erro, use “Estornar” e informe o motivo. “Validar” confirma que o gasto foi conferido.</p>
      <ul className="flex flex-col gap-1.5">
        {investimentos.length === 0 && <li className="text-[12.5px] italic text-[var(--color-ink-3)]">Nenhum gasto registrado.</li>}
        {investimentos.map(i => (
          <li key={i.id} className="flex items-center justify-between gap-2 text-[12.5px] rounded-lg border border-[var(--color-border)] bg-white px-3 py-2">
            <span className={i.situacao === 'estornado' ? 'line-through text-[var(--color-ink-3)]' : ''}>
              {formatarDataISO(i.data)} · {formatarBRL(i.valor)}{i.descricao ? ` · ${i.descricao}` : ''}
            </span>
            <span className="flex items-center gap-2 shrink-0">
              <span className="text-[11px] text-[var(--color-ink-3)]">{i.situacao === 'validado' ? `validado ${formatarDataHora(i.validado_em)}` : i.situacao === 'estornado' ? `estornado: ${i.estorno_motivo}` : 'não validado'}</span>
              {i.situacao === 'informado' && <button className={BOTAO_SECUNDARIO} onClick={() => agir(i.id, { acao: 'validar' })}>Validar</button>}
              {i.situacao !== 'estornado' && <button className={BOTAO_SECUNDARIO} onClick={() => { const m = window.prompt('Motivo do estorno:'); if (m && m.trim()) void agir(i.id, { acao: 'estornar', motivo: m }) }}>Estornar</button>}
            </span>
          </li>
        ))}
      </ul>
      <div className="mt-3 grid grid-cols-2 md:grid-cols-[140px_140px_1fr_auto] gap-2 items-end">
        <div><label className={ROTULO_CLASSE}>Data</label><input type="date" className={INPUT_CLASSE} value={data} onChange={e => setData(e.target.value)} /></div>
        <div><label className={ROTULO_CLASSE}>Valor (R$)</label><input className={INPUT_CLASSE} inputMode="decimal" value={valor} onChange={e => setValor(e.target.value)} /></div>
        <div className="col-span-2 md:col-span-1"><label className={ROTULO_CLASSE}>Descrição</label><input className={INPUT_CLASSE} value={descricao} onChange={e => setDescricao(e.target.value)} /></div>
        <button className={BOTAO_PRIMARIO} onClick={registrar} disabled={ocupado}>Registrar gasto</button>
      </div>
      {erro && <p role="alert" className="mt-2 rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-[12.5px] text-red-700">{erro}</p>}
    </div>
  )
}

function Conformidade({ campanha, perfis, onAtualizar }: { campanha: Campanha; perfis: MarketingProps['perfis']; onAtualizar: () => void }) {
  const situacao = situacaoConformidade(campanha.conformidade)
  const itens = ((campanha.conformidade as { itens?: Record<string, boolean> } | null | undefined)?.itens) ?? {}
  const [erro, setErro] = useState<string | null>(null)
  const quem = perfis.find(p => p.id === situacao.revisadoPor)?.nome

  async function alternar(id: string, marcado: boolean) {
    setErro(null)
    try { await requisitar(`/api/marketing/campanhas/${campanha.id}/conformidade`, jsonInit('PATCH', { itens: { [id]: marcado } })); onAtualizar() }
    catch (e) { setErro(e instanceof Error ? e.message : 'Não foi possível salvar.') }
  }

  return (
    <div className="border-t border-[var(--color-border)] pt-4">
      <p className="text-[12px] font-semibold text-[var(--color-ink)]">
        Conformidade (OAB, plataforma e LGPD) — {situacao.marcados} de {situacao.total} conferidos
        {situacao.estado === 'aprovada' ? ' · checklist completo' : ''}
      </p>
      <p className="mb-2 text-[11.5px] text-[var(--color-ink-3)]">
        Conferência feita por uma pessoa: o sistema só registra quem marcou e quando, e não aprova nada sozinho. É um roteiro de apoio, não parecer jurídico — confira o Provimento 205/2021 do CFOAB e as políticas da plataforma.
        {situacao.revisadoEm ? ` Última conferência: ${quem ?? 'usuário'}, ${formatarDataHora(situacao.revisadoEm)}.` : ''}
      </p>
      <ul className="flex flex-col gap-1.5">
        {CHECKLIST.map(i => (
          <li key={i.id}>
            <label className="flex items-start gap-2 text-[12.5px]">
              <input type="checkbox" className="mt-0.5" checked={itens[i.id] === true} onChange={e => void alternar(i.id, e.target.checked)} />
              <span>{i.texto}</span>
            </label>
          </li>
        ))}
      </ul>
      {erro && <p role="alert" className="mt-2 rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-[12.5px] text-red-700">{erro}</p>}
    </div>
  )
}
