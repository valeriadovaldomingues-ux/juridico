'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import type { Solicitacao } from '@/lib/marketing/tipos'
import { formatarDataHora, formatarDataISO, ROTULO_PRIORIDADE, ROTULO_STATUS_SOLICITACAO } from '@/lib/marketing/formato'
import { solicitacaoEmAtraso } from '@/lib/marketing/painel'
import { jsonInit, requisitar } from '@/lib/marketing/cliente-http'
import { PRIORIDADES, STATUS_SOLICITACAO } from '@/lib/marketing/validacao'
import { BOTAO_PRIMARIO, BOTAO_SECUNDARIO, CARTAO, INPUT_CLASSE, ROTULO_CLASSE } from './visual'
import type { MarketingProps } from './MarketingPage'

export default function Solicitacoes({ solicitacoes, respostas, perfis, usuarioId, hoje }: MarketingProps & { hoje: Date }) {
  const router = useRouter()
  const [assunto, setAssunto] = useState('')
  const [descricao, setDescricao] = useState('')
  const [destinatario, setDestinatario] = useState('')
  const [prazo, setPrazo] = useState('')
  const [prioridade, setPrioridade] = useState('media')
  const [erro, setErro] = useState<string | null>(null)
  const nome = (id: string | null) => (id ? perfis.find(p => p.id === id)?.nome ?? '—' : 'Não definido')

  async function chamar(url: string, init: RequestInit) {
    setErro(null)
    try { await requisitar(url, init); router.refresh(); return true } catch (e) { setErro(e instanceof Error ? e.message : 'Não foi possível concluir.'); return false }
  }

  async function criar() {
    const ok = await chamar('/api/marketing/solicitacoes', jsonInit('POST', { assunto, descricao: descricao || null, destinatario_id: destinatario || null, prazo: prazo || null, prioridade }))
    if (ok) { setAssunto(''); setDescricao(''); setDestinatario(''); setPrazo(''); setPrioridade('media') }
  }

  return (
    <div className="flex flex-col gap-5">
      {erro && <p role="alert" className="rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-[12.5px] text-red-700">{erro}</p>}
      <section className={`${CARTAO} px-5 py-4`}>
        <h2 className="text-[14px] font-semibold">Nova solicitação</h2>
        <p className="mb-3 text-[11.5px] text-[var(--color-ink-3)]">Fica registrada com autor, data e prazo. As respostas e o histórico não se apagam.</p>
        <div className="grid md:grid-cols-4 gap-2.5">
          <div className="md:col-span-2"><label className={ROTULO_CLASSE}>Assunto</label><input className={INPUT_CLASSE} value={assunto} onChange={e => setAssunto(e.target.value)} /></div>
          <div><label className={ROTULO_CLASSE}>Destinatário</label>
            <select className={INPUT_CLASSE} value={destinatario} onChange={e => setDestinatario(e.target.value)}>
              <option value="">Não definido</option>
              {perfis.map(p => <option key={p.id} value={p.id}>{p.nome}</option>)}
            </select></div>
          <div className="grid grid-cols-2 gap-2">
            <div><label className={ROTULO_CLASSE}>Prazo</label><input type="date" className={INPUT_CLASSE} value={prazo} onChange={e => setPrazo(e.target.value)} /></div>
            <div><label className={ROTULO_CLASSE}>Prioridade</label>
              <select className={INPUT_CLASSE} value={prioridade} onChange={e => setPrioridade(e.target.value)}>
                {PRIORIDADES.map(p => <option key={p} value={p}>{ROTULO_PRIORIDADE[p]}</option>)}
              </select></div>
          </div>
          <div className="md:col-span-4"><label className={ROTULO_CLASSE}>Descrição</label><textarea className={INPUT_CLASSE} rows={3} value={descricao} onChange={e => setDescricao(e.target.value)} /></div>
        </div>
        <div className="mt-3 flex justify-end"><button className={BOTAO_PRIMARIO} onClick={criar}>Registrar solicitação</button></div>
      </section>

      <section className="flex flex-col gap-3">
        {solicitacoes.length === 0 && <p className="text-[13px] italic text-[var(--color-ink-3)]">Nenhuma solicitação registrada.</p>}
        {solicitacoes.map(s => <Cartao key={s.id} s={s} nome={nome} respostas={respostas.filter(r => r.solicitacao_id === s.id)} usuarioId={usuarioId} hoje={hoje} chamar={chamar} />)}
      </section>
    </div>
  )
}

function Cartao({ s, nome, respostas, hoje, chamar }: {
  s: Solicitacao; nome: (id: string | null) => string; respostas: MarketingProps['respostas']; usuarioId: string; hoje: Date
  chamar: (url: string, init: RequestInit) => Promise<boolean>
}) {
  const [texto, setTexto] = useState('')
  const atraso = solicitacaoEmAtraso(s, hoje)
  return (
    <div className={`${CARTAO} px-4 py-3.5`}>
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <p className="text-[13.5px] font-semibold">{s.assunto}</p>
          <p className="text-[11.5px] text-[var(--color-ink-3)]">
            {nome(s.autor_id)} → {nome(s.destinatario_id)} · criada {formatarDataHora(s.created_at)} · prazo {formatarDataISO(s.prazo)} · prioridade {ROTULO_PRIORIDADE[s.prioridade] ?? s.prioridade}
            {s.visualizada_em ? ` · visualizada ${formatarDataHora(s.visualizada_em)}` : ''}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {atraso && <span className="rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-medium text-red-700">Em atraso</span>}
          <select className="border border-[var(--color-border)] rounded-xl px-2.5 py-1.5 text-xs bg-white" value={s.status} aria-label="Status da solicitação"
            onChange={e => void chamar(`/api/marketing/solicitacoes/${s.id}`, jsonInit('PATCH', { status: e.target.value }))}>
            {STATUS_SOLICITACAO.map(st => <option key={st} value={st}>{ROTULO_STATUS_SOLICITACAO[st]}</option>)}
          </select>
        </div>
      </div>
      {s.descricao && <p className="mt-2 text-[12.5px] whitespace-pre-wrap text-[var(--color-ink-2)]">{s.descricao}</p>}
      {respostas.length > 0 && (
        <ul className="mt-3 flex flex-col gap-1.5">
          {respostas.map(r => (
            <li key={r.id} className="rounded-lg bg-white border border-[var(--color-border)] px-3 py-2 text-[12.5px]">
              <span className="text-[11px] text-[var(--color-ink-3)]">{nome(r.autor_id)} · {formatarDataHora(r.created_at)}</span>
              <p className="whitespace-pre-wrap">{r.texto}</p>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-3 flex gap-2">
        <input className={INPUT_CLASSE} placeholder="Escrever resposta…" value={texto} onChange={e => setTexto(e.target.value)} />
        <button className={BOTAO_SECUNDARIO} onClick={async () => { if (await chamar(`/api/marketing/solicitacoes/${s.id}/respostas`, jsonInit('POST', { texto }))) setTexto('') }}>Responder</button>
      </div>
    </div>
  )
}
