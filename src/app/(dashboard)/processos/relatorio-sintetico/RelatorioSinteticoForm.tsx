'use client'

import { useState } from 'react'
import { Download } from 'lucide-react'
import ClienteBuscaInput from '@/components/relatorios/ClienteBuscaInput'
import type { ClienteBuscaResult } from '@/app/api/clientes/busca/route'

type Modo = 'empresa' | 'pessoa'

export default function RelatorioSinteticoForm({ pessoas }: { pessoas: { id: string; nome: string; processos: number }[] }) {
  const [modo, setModo] = useState<Modo>('empresa')
  const [pessoaId, setPessoaId] = useState(pessoas[0]?.id ?? '')
  const [empresa, setEmpresa] = useState<ClienteBuscaResult | null>(null)
  const escolhida = pessoas.find(p => p.id === pessoaId)

  const botao = 'inline-flex items-center gap-2 px-5 py-2.5 text-[13px] font-semibold text-white bg-[var(--color-sidebar)] hover:bg-[var(--color-petrol)] rounded-xl'
  const aba = (ativo: boolean) => `px-4 py-2 text-[13px] font-semibold rounded-lg transition-colors ${ativo ? 'bg-white text-[var(--color-ink)] shadow-sm' : 'text-[var(--color-ink-3)] hover:text-[var(--color-ink)]'}`

  return (
    <div className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-5 space-y-4">
      <div role="tablist" aria-label="Tipo de relatório" className="inline-flex gap-1 rounded-xl bg-[var(--color-border)]/40 p-1">
        <button type="button" role="tab" aria-selected={modo === 'empresa'} onClick={() => setModo('empresa')} className={aba(modo === 'empresa')}>Empresa / cliente</button>
        <button type="button" role="tab" aria-selected={modo === 'pessoa'} onClick={() => setModo('pessoa')} className={aba(modo === 'pessoa')}>Pessoa (ex.: José Silvestre)</button>
      </div>

      {modo === 'empresa' ? (
        <>
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--color-ink-3)] mb-1.5">Empresa ou cliente</label>
            <ClienteBuscaInput
              selected={empresa}
              onSelect={setEmpresa}
              onClear={() => setEmpresa(null)}
              placeholder="Nome da empresa, nome fantasia, CNPJ ou CPF…"
            />
          </div>
          {empresa ? (
            <a href={`/api/relatorios/sintetico?cliente_id=${encodeURIComponent(empresa.id)}`} download className={botao}>
              <Download size={14} /> Gerar PDF de {empresa.nome}
            </a>
          ) : (
            <p className="text-[12px] text-[var(--color-ink-3)]">Digite ao menos 2 letras e escolha a empresa na lista. O PDF traz todos os processos dela.</p>
          )}
        </>
      ) : pessoas.length === 0 ? (
        <p className="text-[13px] text-[var(--color-ink-3)]">Nenhuma pessoa com processos ligados ainda.</p>
      ) : (
        <>
          <div>
            <label htmlFor="pessoa" className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--color-ink-3)] mb-1.5">Em nome de</label>
            <select id="pessoa" value={pessoaId} onChange={e => setPessoaId(e.target.value)}
              className="w-full rounded-xl border border-[var(--color-border)] bg-white px-3 py-2.5 text-[14px] text-[var(--color-ink)]">
              {pessoas.map(p => <option key={p.id} value={p.id}>{p.nome} — {p.processos} {p.processos === 1 ? 'processo' : 'processos'}</option>)}
            </select>
          </div>
          <a href={`/api/relatorios/sintetico?pessoa_id=${encodeURIComponent(pessoaId)}`} download className={botao}>
            <Download size={14} /> Gerar PDF{escolhida ? ` de ${escolhida.nome}` : ''}
          </a>
        </>
      )}
      <p className="text-[12px] text-[var(--color-ink-3)]">Relatórios grandes levam alguns segundos para gerar.</p>
    </div>
  )
}
