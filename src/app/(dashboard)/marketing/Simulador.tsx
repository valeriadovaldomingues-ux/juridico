'use client'

import { useMemo, useState } from 'react'
import type { Campanha, Canal, Investimento } from '@/lib/marketing/tipos'
import { investimentoDaCampanha } from '@/lib/marketing/painel'
import { simularOrcamento, type Faixa } from '@/lib/marketing/simulador'
import { formatarBRL, formatarNumero, lerValorBR } from '@/lib/marketing/formato'
import { CARTAO, INPUT_CLASSE, ROTULO_CLASSE } from './visual'

function FaixaView({ rotulo, f, formatar }: { rotulo: string; f: Faixa | null; formatar: (n: number) => string }) {
  return (
    <div className="rounded-xl border border-[var(--color-border)] bg-white px-4 py-3">
      <p className="text-[10.5px] font-semibold uppercase tracking-[0.1em] text-[var(--color-ink-3)]">{rotulo}</p>
      {f === null
        ? <p className="mt-1 text-[13px] italic text-[var(--color-ink-3)]">Não estimado (falta dado informado)</p>
        : <>
            <p className="mt-1 text-[20px] font-semibold">{formatar(f.central)}</p>
            <p className="text-[11.5px] text-[var(--color-ink-3)]">faixa observada: {formatar(f.minimo)} a {formatar(f.maximo)}</p>
          </>}
    </div>
  )
}

export default function Simulador({ canais, campanhas, investimentos }: { canais: Canal[]; campanhas: Campanha[]; investimentos: Investimento[] }) {
  const [canalId, setCanalId] = useState('')
  const [valorTxt, setValorTxt] = useState('')
  const valor = lerValorBR(valorTxt)

  const historico = useMemo(() => campanhas
    .filter(c => !canalId || c.canal_id === canalId)
    .map(c => ({
      investimento: investimentoDaCampanha(investimentos, c.id).valor,
      leads: c.leads, contratos: c.contratos, receita_gerada: c.receita_gerada,
    })), [campanhas, investimentos, canalId])

  const r = valorTxt.trim() === '' ? null : valor === null || Number.isNaN(valor) ? 'invalido' as const : simularOrcamento(valor, historico)

  return (
    <div className="flex flex-col gap-4">
      <div className={`${CARTAO} px-5 py-4`}>
        <h2 className="text-[14px] font-semibold">Simulador de orçamento</h2>
        <p className="mt-1 text-[12px] text-[var(--color-ink-3)]">
          Projeta o que o histórico <em>já informado</em> sugere para um valor hipotético. É um cenário para conversar, não uma previsão — e nada aqui altera orçamento ou campanha.
        </p>
        <div className="mt-3 grid md:grid-cols-2 gap-3">
          <div><label className={ROTULO_CLASSE}>Canal (histórico usado)</label>
            <select className={INPUT_CLASSE} value={canalId} onChange={e => setCanalId(e.target.value)}>
              <option value="">Todos os canais</option>{canais.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
            </select></div>
          <div><label className={ROTULO_CLASSE}>Valor a simular (R$)</label><input className={INPUT_CLASSE} inputMode="decimal" value={valorTxt} onChange={e => setValorTxt(e.target.value)} placeholder="Ex.: 3.000,00" /></div>
        </div>
      </div>

      {r === 'invalido' && <p className="text-[12.5px] text-red-700">Digite um valor em reais válido.</p>}
      {r && r !== 'invalido' && !r.disponivel && (
        <div className={`${CARTAO} px-5 py-4`}><p className="text-[13px] font-medium">Não há base suficiente para simular.</p><p className="mt-1 text-[12.5px] text-[var(--color-ink-2)]">{r.motivo}</p></div>
      )}
      {r && r !== 'invalido' && r.disponivel && (
        <div className="flex flex-col gap-3">
          <p className="text-[12.5px] text-[var(--color-ink-2)]">Cenário para {formatarBRL(r.valor)}, com base em {r.base.consideradas} de {r.base.total} campanhas.</p>
          <div className="grid md:grid-cols-3 gap-3">
            <FaixaView rotulo="Leads" f={r.leads} formatar={n => formatarNumero(n)} />
            <FaixaView rotulo="Contratos" f={r.contratos} formatar={n => formatarNumero(n)} />
            <FaixaView rotulo="Receita" f={r.receita} formatar={formatarBRL} />
          </div>
          <div className={`${CARTAO} px-5 py-3.5`}>
            <p className="text-[12px] font-semibold">Premissas usadas</p>
            <ul className="mt-1.5 list-disc pl-5 text-[12px] text-[var(--color-ink-2)] flex flex-col gap-1">{r.premissas.map(p => <li key={p}>{p}</li>)}</ul>
          </div>
          <p className="rounded-xl border border-[var(--color-copper)]/40 bg-[var(--color-copper-soft)]/30 px-4 py-2.5 text-[12px] text-[var(--color-ink-2)]">{r.aviso}</p>
        </div>
      )}
    </div>
  )
}
