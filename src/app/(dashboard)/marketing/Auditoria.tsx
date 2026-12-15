'use client'

import type { Historico } from '@/lib/marketing/tipos'
import { formatarDataHora } from '@/lib/marketing/formato'
import { CARTAO } from './visual'
import type { MarketingProps } from './MarketingPage'

const TABELA: Record<string, string> = {
  marketing_canais: 'Canal', marketing_campanhas: 'Campanha', marketing_investimentos: 'Investimento',
  marketing_orcamentos: 'Orçamento', marketing_solicitacoes: 'Solicitação', marketing_config: 'Limite de alerta',
}

const IGNORAR = new Set(['id', 'created_at', 'updated_at', 'criado_por', 'atualizado_por', 'metricas_atualizadas_por'])

function valor(v: unknown): string {
  if (v === null || v === undefined) return 'não informado'
  if (Array.isArray(v)) return v.length ? v.join(', ') : '—'
  if (typeof v === 'object') return JSON.stringify(v)
  return String(v)
}

function resumo(h: Historico): string {
  if (h.acao === 'INSERT') return 'Registro criado'
  const linhas = Object.entries(h.alteracoes)
    .filter(([campo]) => !IGNORAR.has(campo))
    .map(([campo, mud]) => {
      const m = mud as { de?: unknown; para?: unknown }
      return `${campo.replace(/_/g, ' ')}: ${valor(m.de)} → ${valor(m.para)}`
    })
  return linhas.join(' · ') || 'Alteração'
}

export default function Auditoria({ historico, perfis, orcamentos }: MarketingProps) {
  const nome = (id: string | null) => (id ? perfis.find(p => p.id === id)?.nome ?? 'Usuário' : 'Sistema')
  return (
    <div className="flex flex-col gap-3">
      <p className="text-[12px] text-[var(--color-ink-3)]">
        Registro permanente: ninguém consegue editar nem apagar estas linhas. Mostrando os últimos {historico.length} eventos
        {orcamentos.length ? ` (inclui ${orcamentos.length} aprovação(ões) de orçamento)` : ''}.
      </p>
      <div className={`${CARTAO} overflow-x-auto`}>
        <table className="w-full text-[12.5px]">
          <thead>
            <tr className="text-left text-[10.5px] uppercase tracking-[0.08em] text-[var(--color-ink-3)] border-b border-[var(--color-border)]">
              <th className="px-4 py-2.5">Quando</th><th className="px-3 py-2.5">Quem</th><th className="px-3 py-2.5">O quê</th><th className="px-3 py-2.5">Alteração</th>
            </tr>
          </thead>
          <tbody>
            {historico.length === 0 && <tr><td colSpan={4} className="px-4 py-6 text-center text-[var(--color-ink-3)]">Nenhum evento registrado.</td></tr>}
            {historico.map(h => (
              <tr key={h.id} className="border-b border-[var(--color-border)] last:border-0 align-top">
                <td className="px-4 py-2.5 whitespace-nowrap">{formatarDataHora(h.em)}</td>
                <td className="px-3 py-2.5">{nome(h.usuario_id)}</td>
                <td className="px-3 py-2.5">{TABELA[h.tabela] ?? h.tabela}</td>
                <td className="px-3 py-2.5 text-[var(--color-ink-2)]">{resumo(h)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
