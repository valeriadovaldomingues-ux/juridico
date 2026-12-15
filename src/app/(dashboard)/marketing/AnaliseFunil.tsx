'use client'

import { useMemo } from 'react'
import { Download } from 'lucide-react'
import {
  conversaoEntreEtapas, desempenhoPorArea, ETAPAS, honorariosRecebidos, perdasPorMotivo, ROTULO_ETAPA, ROTULO_MOTIVO,
  tempoMedioPorEtapa, type CobrancaPaga, type Etapa, type MotivoPerda, type Oportunidade, type Passagem,
} from '@/lib/marketing/funil'
import { somar } from '@/lib/marketing/painel'
import { paraCsv } from '@/lib/marketing/exportar'
import { formatarBRL, formatarNumero } from '@/lib/marketing/formato'
import { BOTAO_SECUNDARIO, CARTAO } from './visual'
import { baixarCsv } from './baixar'

const nao = <span className="italic text-[var(--color-ink-3)]">Não informado</span>
const indisp = (motivo: string) => <span className="italic text-[var(--color-ink-3)]" title={motivo}>Indisponível</span>

// Passos usados na conversão entre etapas (cada uma é "chegou em A → chegou em B").
const PASSOS: Array<[Etapa, Etapa]> = [
  ['novo_contato', 'contato_realizado'], ['contato_realizado', 'lead_qualificado'], ['lead_qualificado', 'reuniao_agendada'],
  ['reuniao_agendada', 'reuniao_realizada'], ['reuniao_realizada', 'proposta_enviada'], ['proposta_enviada', 'contrato_fechado'],
]

export default function AnaliseFunil({ oportunidades, passagens, cobrancasPagas }: {
  oportunidades: Oportunidade[]; passagens: Passagem[]; cobrancasPagas: CobrancaPaga[] | null
}) {
  const perdas = useMemo(() => perdasPorMotivo(oportunidades), [oportunidades])
  const areas = useMemo(() => desempenhoPorArea(oportunidades), [oportunidades])
  const tempos = useMemo(() => tempoMedioPorEtapa(passagens), [passagens])
  const recebidoTotal = useMemo(() => {
    if (!cobrancasPagas) return null
    return somar(oportunidades.filter(o => o.etapa === 'contrato_fechado').map(o => honorariosRecebidos(o, cobrancasPagas).valor))
  }, [oportunidades, cobrancasPagas])

  function exportarPerdas() {
    baixarCsv('perdas-por-motivo.csv', paraCsv([
      { titulo: 'Motivo', valor: (m: (typeof perdas.motivos)[number]) => ROTULO_MOTIVO[m.motivo as MotivoPerda] ?? m.motivo },
      { titulo: 'Quantidade', valor: m => m.quantidade },
      { titulo: 'Percentual', valor: m => Math.round(m.percentual * 10) / 10 },
    ], perdas.motivos))
  }
  function exportarAreas() {
    baixarCsv('desempenho-por-area.csv', paraCsv([
      { titulo: 'Área', valor: (a: (typeof areas)[number]) => a.area },
      { titulo: 'Oportunidades', valor: a => a.total },
      { titulo: 'Em andamento', valor: a => a.abertas },
      { titulo: 'Fechados', valor: a => a.fechados },
      { titulo: 'Perdidos', valor: a => a.perdidos },
      { titulo: 'Taxa de fechamento (%)', valor: a => (a.taxaFechamento.disponivel ? Math.round(a.taxaFechamento.valor * 10) / 10 : null) },
      { titulo: 'Honorários contratados', valor: a => a.honorariosContratados.valor },
      { titulo: 'Ticket médio', valor: a => a.ticketMedio },
    ], areas))
  }

  return (
    <div className="flex flex-col gap-6">
      <section className={`${CARTAO} px-5 py-4`}>
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-[14px] font-semibold">Análise de perdas</h2>
            <p className="text-[11.5px] text-[var(--color-ink-3)]">Negócios perdidos e leads desqualificados, por motivo declarado. O motivo é obrigatório no sistema.</p>
          </div>
          <button className={BOTAO_SECUNDARIO} onClick={exportarPerdas} disabled={perdas.total === 0}><Download size={14} /> CSV</button>
        </div>
        {perdas.total === 0 ? <p className="mt-3 text-[12.5px] text-[var(--color-ink-3)]">Nenhuma perda ou desqualificação registrada ainda.</p> : (
          <>
            <p className="mt-3 text-[12.5px] text-[var(--color-ink-2)]">
              {perdas.total} no total: {perdas.perdidos} contrato(s) perdido(s) e {perdas.desqualificados} lead(s) desqualificado(s).
              Honorário perdido (proposto, ou estimado quando não houve proposta): {perdas.valorPerdido.valor === null ? nao : formatarBRL(perdas.valorPerdido.valor)}
              {perdas.valorPerdido.valor !== null && perdas.valorPerdido.ausentes > 0 ? ` — ${perdas.valorPerdido.ausentes} perda(s) sem valor informado` : ''}.
            </p>
            <ul className="mt-3 flex flex-col gap-2">
              {perdas.motivos.map(m => (
                <li key={m.motivo} className="text-[12.5px]">
                  <div className="flex justify-between"><span>{ROTULO_MOTIVO[m.motivo as MotivoPerda] ?? 'Sem motivo registrado'}</span><span className="text-[var(--color-ink-3)]">{m.quantidade} ({formatarNumero(m.percentual)}%)</span></div>
                  <div className="mt-1 h-1.5 rounded-full bg-[var(--color-surface-warm)]"><div className="h-1.5 rounded-full bg-[var(--color-copper)]" style={{ width: `${m.percentual}%` }} /></div>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      <section className={`${CARTAO} px-5 py-4`}>
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-[14px] font-semibold">Desempenho por área jurídica</h2>
            <p className="text-[11.5px] text-[var(--color-ink-3)]">Taxa de fechamento = fechados ÷ (fechados + perdidos). Negócios ainda em andamento não entram na taxa.</p>
          </div>
          <button className={BOTAO_SECUNDARIO} onClick={exportarAreas} disabled={areas.length === 0}><Download size={14} /> CSV</button>
        </div>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-[12.5px]">
            <thead>
              <tr className="text-left text-[10.5px] uppercase tracking-[0.08em] text-[var(--color-ink-3)] border-b border-[var(--color-border)]">
                <th className="py-2 pr-3">Área</th><th className="px-3 py-2">Oport.</th><th className="px-3 py-2">Fechados</th><th className="px-3 py-2">Perdidos</th>
                <th className="px-3 py-2">Taxa de fechamento</th><th className="px-3 py-2">Honorários contratados</th><th className="px-3 py-2">Ticket médio</th>
              </tr>
            </thead>
            <tbody>
              {areas.length === 0 && <tr><td colSpan={7} className="py-4 text-center text-[var(--color-ink-3)]">Nenhuma oportunidade cadastrada.</td></tr>}
              {areas.map(a => (
                <tr key={a.area} className="border-b border-[var(--color-border)] last:border-0">
                  <td className="py-2 pr-3 font-medium">{a.area}</td>
                  <td className="px-3 py-2">{a.total}</td><td className="px-3 py-2">{a.fechados}</td><td className="px-3 py-2">{a.perdidos}</td>
                  <td className="px-3 py-2">{a.taxaFechamento.disponivel ? `${formatarNumero(a.taxaFechamento.valor)}% (de ${a.taxaFechamento.denominador.valor})` : indisp(a.taxaFechamento.motivo)}</td>
                  <td className="px-3 py-2">{a.honorariosContratados.valor === null ? nao : formatarBRL(a.honorariosContratados.valor)}</td>
                  <td className="px-3 py-2">{a.ticketMedio === null ? nao : formatarBRL(a.ticketMedio)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {recebidoTotal && (
          <p className="mt-3 text-[12px] text-[var(--color-ink-2)]">
            Honorários efetivamente recebidos dos contratos fechados: {recebidoTotal.valor === null ? nao : formatarBRL(recebidoTotal.valor)}
            {' '}— vem das cobranças pagas (por contrato quando há vínculo; senão pelo cliente vinculado). Contratado e recebido são números diferentes.
          </p>
        )}
      </section>

      <section className={`${CARTAO} px-5 py-4`}>
        <h2 className="text-[14px] font-semibold">Conversão entre etapas e tempo em cada etapa</h2>
        <p className="text-[11.5px] text-[var(--color-ink-3)]">Calculados com o histórico real de passagens de cada oportunidade. Sem histórico suficiente, aparece “Indisponível”.</p>
        <div className="mt-3 grid md:grid-cols-2 gap-5">
          <ul className="flex flex-col gap-1.5">
            {PASSOS.map(([de, para]) => {
              const r = conversaoEntreEtapas(passagens, de, para)
              return (
                <li key={`${de}-${para}`} className="flex justify-between gap-3 text-[12.5px] border-b border-[var(--color-border)] pb-1.5">
                  <span>{ROTULO_ETAPA[de]} → {ROTULO_ETAPA[para]}</span>
                  <span className="shrink-0">{r.disponivel ? `${formatarNumero(r.valor)}% (de ${r.denominador.valor})` : indisp(r.motivo)}</span>
                </li>
              )
            })}
          </ul>
          <ul className="flex flex-col gap-1.5">
            {ETAPAS.map(e => {
              const t = tempos[e]
              return (
                <li key={e} className="flex justify-between gap-3 text-[12.5px] border-b border-[var(--color-border)] pb-1.5">
                  <span>{ROTULO_ETAPA[e]}</span>
                  <span className="shrink-0">{t ? `${formatarNumero(t.dias)} dia(s) em média (${t.amostra})` : <span className="italic text-[var(--color-ink-3)]">sem dado</span>}</span>
                </li>
              )
            })}
          </ul>
        </div>
      </section>
    </div>
  )
}
