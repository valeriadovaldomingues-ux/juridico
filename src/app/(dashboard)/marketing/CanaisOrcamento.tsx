'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import type { Canal } from '@/lib/marketing/tipos'
import { formatarBRL, formatarDataHora, lerValorBR, ROTULO_SITUACAO_CANAL } from '@/lib/marketing/formato'
import { investimentoDaCampanha, somar } from '@/lib/marketing/painel'
import { jsonInit, requisitar } from '@/lib/marketing/cliente-http'
import { SITUACOES_CANAL } from '@/lib/marketing/validacao'
import { BOTAO_PRIMARIO, BOTAO_SECUNDARIO, CARTAO, INPUT_CLASSE, ROTULO_CLASSE } from './visual'
import type { MarketingProps } from './MarketingPage'

export default function CanaisOrcamento({ canais, campanhas, investimentos, orcamentos, config, perfis, mes }: MarketingProps & { mes: string }) {
  const router = useRouter()
  const [erro, setErro] = useState<string | null>(null)
  const [novoCanal, setNovoCanal] = useState('')
  const [canalOrc, setCanalOrc] = useState('')
  const [valorOrc, setValorOrc] = useState('')
  const [justificativa, setJustificativa] = useState('')
  const nomePerfil = (id: string) => perfis.find(p => p.id === id)?.nome ?? '—'
  const nomeCanal = (id: string | null) => (id ? canais.find(c => c.id === id)?.nome ?? '—' : 'Total do mês')

  async function chamar(url: string, init: RequestInit) {
    setErro(null)
    try { await requisitar(url, init); router.refresh() } catch (e) { setErro(e instanceof Error ? e.message : 'Não foi possível concluir.') }
  }

  async function aprovarOrcamento() {
    const v = lerValorBR(valorOrc)
    if (v === null || Number.isNaN(v) || v < 0) { setErro('Digite o valor aprovado (zero ou mais).'); return }
    await chamar('/api/marketing/orcamentos', jsonInit('POST', { mes: mes.slice(0, 7), canal_id: canalOrc || null, valor_aprovado: v, justificativa: justificativa || null }))
    setValorOrc(''); setJustificativa('')
  }

  const orcDoMes = orcamentos.filter(o => o.mes === mes)
  const cfg = (chave: string) => config.find(c => c.chave === chave)

  return (
    <div className="flex flex-col gap-6">
      {erro && <p role="alert" className="rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-[12.5px] text-red-700">{erro}</p>}

      <section className={`${CARTAO} px-5 py-4`}>
        <h2 className="text-[14px] font-semibold">Orçamento de {mes.slice(5, 7)}/{mes.slice(0, 4)}</h2>
        <p className="mb-3 text-[11.5px] text-[var(--color-ink-3)]">Cada aprovação fica registrada com data e quem aprovou. Para alterar um orçamento já aprovado é preciso informar a justificativa. Nada é redistribuído automaticamente.</p>
        <div className="grid md:grid-cols-[1fr_160px_1fr_auto] gap-2 items-end">
          <div><label className={ROTULO_CLASSE}>Canal</label>
            <select className={INPUT_CLASSE} value={canalOrc} onChange={e => setCanalOrc(e.target.value)}>
              <option value="">Total do mês (todos os canais)</option>
              {canais.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
            </select></div>
          <div><label className={ROTULO_CLASSE}>Valor aprovado (R$)</label><input className={INPUT_CLASSE} inputMode="decimal" value={valorOrc} onChange={e => setValorOrc(e.target.value)} /></div>
          <div><label className={ROTULO_CLASSE}>Justificativa (obrigatória se for alteração)</label><input className={INPUT_CLASSE} value={justificativa} onChange={e => setJustificativa(e.target.value)} /></div>
          <button className={BOTAO_PRIMARIO} onClick={aprovarOrcamento}>Aprovar</button>
        </div>
        <ul className="mt-4 flex flex-col gap-1.5">
          {orcDoMes.length === 0 && <li className="text-[12.5px] italic text-[var(--color-ink-3)]">Nenhum orçamento aprovado para este mês.</li>}
          {orcDoMes.map(o => (
            <li key={o.id} className="text-[12.5px] rounded-lg border border-[var(--color-border)] bg-white px-3 py-2">
              <strong>{formatarBRL(o.valor_aprovado)}</strong> · {nomeCanal(o.canal_id)} · aprovado por {nomePerfil(o.aprovado_por)} em {formatarDataHora(o.aprovado_em)}
              {o.justificativa ? <span className="text-[var(--color-ink-3)]"> — {o.justificativa}</span> : null}
            </li>
          ))}
        </ul>
      </section>

      <section className={`${CARTAO} px-5 py-4`}>
        <h2 className="text-[14px] font-semibold">Limites dos alertas</h2>
        <p className="mb-3 text-[11.5px] text-[var(--color-ink-3)]">Definidos pelos sócios. Cada alteração fica no histórico.</p>
        <div className="flex gap-4 flex-wrap">
          {(['dias_sem_atualizacao', 'orcamento_alerta_percentual'] as const).map(chave => (
            <LimiteConfig key={chave} chave={chave} rotulo={chave === 'dias_sem_atualizacao' ? 'Dias sem atualização' : 'Alerta de orçamento (%)'} valor={cfg(chave)?.valor} onSalvar={(v) => chamar('/api/marketing/config', jsonInit('PATCH', { chave, valor: v }))} />
          ))}
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-[14px] font-semibold">Canais</h2>
        {canais.map(canal => {
          const cs = campanhas.filter(c => c.canal_id === canal.id)
          const gasto = somar(cs.map(c => investimentoDaCampanha(investimentos, c.id).valor)).valor
          return <CanalCard key={canal.id} canal={canal} qtdCampanhas={cs.length} gasto={gasto} perfis={perfis} onSalvar={(corpo) => chamar(`/api/marketing/canais/${canal.id}`, jsonInit('PATCH', corpo))} />
        })}
        <div className="flex gap-2 items-end">
          <div className="flex-1"><label className={ROTULO_CLASSE}>Novo canal</label><input className={INPUT_CLASSE} value={novoCanal} onChange={e => setNovoCanal(e.target.value)} placeholder="Ex.: Podcast, Parceria com contador…" /></div>
          <button className={BOTAO_SECUNDARIO} onClick={async () => { await chamar('/api/marketing/canais', jsonInit('POST', { nome: novoCanal })); setNovoCanal('') }}>Adicionar canal</button>
        </div>
        <p className="text-[11.5px] text-[var(--color-ink-3)]">
          Publicidade no ChatGPT/OpenAI: cadastro manual por enquanto. Integração automática só será ligada se existir API oficial e a conta anunciante for elegível — isso ainda não foi verificado.
        </p>
      </section>
    </div>
  )
}

function LimiteConfig({ rotulo, valor, onSalvar }: { chave: string; rotulo: string; valor: number | undefined; onSalvar: (v: number) => void }) {
  const [v, setV] = useState(valor === undefined ? '' : String(valor))
  return (
    <div className="flex items-end gap-2">
      <div><label className={ROTULO_CLASSE}>{rotulo}</label><input className={`${INPUT_CLASSE} w-28`} inputMode="numeric" value={v} onChange={e => setV(e.target.value)} /></div>
      <button className={BOTAO_SECUNDARIO} onClick={() => onSalvar(Number(v))}>Salvar</button>
    </div>
  )
}

function CanalCard({ canal, qtdCampanhas, gasto, perfis, onSalvar }: {
  canal: Canal; qtdCampanhas: number; gasto: number | null; perfis: MarketingProps['perfis']; onSalvar: (corpo: Record<string, unknown>) => void
}) {
  const [situacao, setSituacao] = useState(canal.situacao)
  const [responsavel, setResponsavel] = useState(canal.responsavel_id ?? '')
  const [fonte, setFonte] = useState(canal.fonte_informacoes ?? '')
  const [obs, setObs] = useState(canal.observacoes ?? '')
  const mudou = situacao !== canal.situacao || responsavel !== (canal.responsavel_id ?? '') || fonte !== (canal.fonte_informacoes ?? '') || obs !== (canal.observacoes ?? '')
  return (
    <div className={`${CARTAO} px-4 py-3.5`}>
      <div className="flex items-baseline justify-between gap-3 flex-wrap">
        <p className="text-[13.5px] font-semibold">{canal.nome}</p>
        <p className="text-[11.5px] text-[var(--color-ink-3)]">{qtdCampanhas} campanha(s) · investimento {gasto === null ? 'não informado' : formatarBRL(gasto)} · atualizado {formatarDataHora(canal.updated_at)}</p>
      </div>
      <div className="mt-2.5 grid md:grid-cols-4 gap-2.5">
        <div><label className={ROTULO_CLASSE}>Situação</label>
          <select className={INPUT_CLASSE} value={situacao} onChange={e => setSituacao(e.target.value)}>
            {SITUACOES_CANAL.map(s => <option key={s} value={s}>{ROTULO_SITUACAO_CANAL[s]}</option>)}
          </select></div>
        <div><label className={ROTULO_CLASSE}>Responsável</label>
          <select className={INPUT_CLASSE} value={responsavel} onChange={e => setResponsavel(e.target.value)}>
            <option value="">Não definido</option>
            {perfis.map(p => <option key={p.id} value={p.id}>{p.nome}</option>)}
          </select></div>
        <div><label className={ROTULO_CLASSE}>Fonte das informações</label><input className={INPUT_CLASSE} value={fonte} onChange={e => setFonte(e.target.value)} placeholder="Ex.: relatório mensal da agência" /></div>
        <div><label className={ROTULO_CLASSE}>Observações estratégicas</label><input className={INPUT_CLASSE} value={obs} onChange={e => setObs(e.target.value)} /></div>
      </div>
      {mudou && (
        <div className="mt-2.5 flex justify-end">
          <button className={BOTAO_PRIMARIO} onClick={() => onSalvar({ situacao, responsavel_id: responsavel || null, fonte_informacoes: fonte || null, observacoes: obs || null })}>Salvar alterações</button>
        </div>
      )}
    </div>
  )
}
