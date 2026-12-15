'use client'

import { useMemo } from 'react'
import { Bot } from 'lucide-react'
import { analisar, type Achado } from '@/lib/marketing/analista'
import type { Oportunidade } from '@/lib/marketing/funil'
import type { CampanhaPainel, InvestimentoPainel } from '@/lib/marketing/painel'
import { CARTAO } from './visual'

const GRUPOS: Array<{ tipo: Achado['tipo']; titulo: string; ajuda: string; cor: string }> = [
  { tipo: 'fato', titulo: 'Fatos', ajuda: 'Contas diretas sobre o que foi registrado.', cor: '#0D2235' },
  { tipo: 'hipotese', titulo: 'Hipóteses (a verificar)', ajuda: 'Padrões que merecem conferência. Não provam causa.', cor: '#b45309' },
  { tipo: 'recomendacao', titulo: 'Recomendações de conferência', ajuda: 'Só conferência de dados e de processo. Verba é decisão dos sócios.', cor: '#059669' },
]

export default function Analista({ campanhas, investimentos, oportunidades, hoje }: {
  campanhas: CampanhaPainel[]; investimentos: InvestimentoPainel[]; oportunidades: Oportunidade[]; hoje: Date
}) {
  const analise = useMemo(() => analisar({ campanhas, investimentos, oportunidades, hoje }), [campanhas, investimentos, oportunidades, hoje])
  return (
    <div className="flex flex-col gap-4">
      <div className={`${CARTAO} px-5 py-4 flex gap-3 items-start`}>
        <Bot size={18} className="mt-0.5 text-[var(--color-copper)] shrink-0" />
        <div>
          <h2 className="text-[14px] font-semibold">Analista Estratégico PEDV</h2>
          <p className="mt-1 text-[12px] leading-relaxed text-[var(--color-ink-3)]">
            Funciona por regras fixas, dentro do sistema: nenhum dado sai para serviço externo e não há custo de IA.
            Separa o que é fato, o que é hipótese e o que é recomendação, e mostra de onde cada coisa saiu.
            Não conclui sem amostra suficiente e nunca sugere aumentar, reduzir ou mover verba.
          </p>
        </div>
      </div>

      {analise.limites.length > 0 && (
        <div className="rounded-xl border border-[var(--color-copper)]/40 bg-[var(--color-copper-soft)]/30 px-4 py-3">
          <p className="text-[12px] font-semibold">Limites desta análise</p>
          <ul className="mt-1 list-disc pl-5 text-[12px] text-[var(--color-ink-2)]">{analise.limites.map(l => <li key={l}>{l}</li>)}</ul>
        </div>
      )}

      {analise.achados.length === 0 && analise.limites.length === 0 && <p className="text-[13px] text-[var(--color-ink-3)]">Nada a apontar com os dados atuais.</p>}

      {GRUPOS.map(g => {
        const itens = analise.achados.filter(a => a.tipo === g.tipo)
        if (itens.length === 0) return null
        return (
          <section key={g.tipo} className={`${CARTAO} px-5 py-4`}>
            <h3 className="text-[13px] font-semibold" style={{ color: g.cor }}>{g.titulo}</h3>
            <p className="text-[11.5px] text-[var(--color-ink-3)]">{g.ajuda}</p>
            <ul className="mt-3 flex flex-col gap-3">
              {itens.map((a, i) => (
                <li key={`${g.tipo}-${i}`} className="border-l-2 pl-3" style={{ borderColor: g.cor }}>
                  <p className="text-[12.5px] text-[var(--color-ink)]">{a.texto}</p>
                  <p className="mt-0.5 text-[11px] text-[var(--color-ink-3)]">Evidência: {a.evidencia}</p>
                </li>
              ))}
            </ul>
          </section>
        )
      })}
    </div>
  )
}
