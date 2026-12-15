'use client'

import { useState } from 'react'
import Funil, { type FunilProps } from './Funil'
import AnaliseFunil from './AnaliseFunil'
import type { Passagem } from '@/lib/marketing/funil'

// Área do comercial: funil e análise de perdas/áreas. Sem investimento, orçamento, receita,
// campanhas completas, auditoria nem cobranças — esses dados nem chegam ao navegador.
export default function ComercialPage(props: Omit<FunilProps, 'clientes' | 'cobrancasPagas'> & { passagens: Passagem[] }) {
  const [aba, setAba] = useState<'funil' | 'analise'>('funil')
  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="font-brand text-[30px] font-semibold text-[var(--color-ink)] leading-none">Funil comercial</h1>
        <p className="mt-2 text-[12.5px] text-[var(--color-ink-3)]">Do primeiro contato ao contrato. Perder ou desqualificar um negócio exige o motivo; fechar exige o valor contratado.</p>
      </div>
      <div className="flex gap-1.5 border-b border-[var(--color-border)]">
        {([['funil', 'Funil'], ['analise', 'Perdas e áreas']] as const).map(([id, rotulo]) => (
          <button key={id} onClick={() => setAba(id)} className={`px-3.5 py-2 text-[13px] font-medium -mb-px border-b-2 ${aba === id ? 'border-[var(--color-copper)] text-[var(--color-ink)]' : 'border-transparent text-[var(--color-ink-3)] hover:text-[var(--color-ink-2)]'}`}>{rotulo}</button>
        ))}
      </div>
      {aba === 'funil' && <Funil {...props} clientes={null} cobrancasPagas={null} />}
      {aba === 'analise' && <AnaliseFunil oportunidades={props.oportunidades} passagens={props.passagens} cobrancasPagas={null} />}
    </div>
  )
}
