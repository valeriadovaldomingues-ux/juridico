import { Hourglass, TriangleAlert } from 'lucide-react'

export function AvisoAguardandoAtivacao() {
  return (
    <div className="max-w-xl mx-auto mt-10 rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] px-6 py-8 text-center">
      <Hourglass size={20} className="mx-auto mb-3 text-[var(--color-copper)]" strokeWidth={1.5} />
      <h1 className="font-brand text-[26px] font-semibold text-[var(--color-ink)]">Marketing & Inteligência Comercial</h1>
      <p className="mt-2 text-[13px] font-semibold text-[var(--color-copper)] uppercase tracking-[0.14em]">Módulo aguardando ativação</p>
      <p className="mt-3 text-[13px] text-[var(--color-ink-2)]">As tabelas do módulo ainda não existem no banco de dados. Nada foi perdido.</p>
    </div>
  )
}

export function AvisoErroCarregamento() {
  return (
    <div className="max-w-xl mx-auto mt-10 rounded-2xl border border-red-200 bg-red-50 px-6 py-6 text-center">
      <TriangleAlert size={20} className="mx-auto mb-2 text-red-600" />
      <p className="text-[14px] font-semibold text-red-800">Não foi possível carregar o módulo de Marketing.</p>
      <p className="mt-1 text-[12px] text-red-700">Recarregue a página. Se continuar, avise o suporte.</p>
    </div>
  )
}

/** O funil (Fase 2) ainda não foi ativado no banco: o resto do módulo continua funcionando. */
export function AvisoFunil() {
  return (
    <div className="max-w-xl rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] px-6 py-6">
      <Hourglass size={18} className="mb-2 text-[var(--color-copper)]" strokeWidth={1.5} />
      <p className="text-[14px] font-semibold text-[var(--color-ink)]">Funil comercial aguardando ativação</p>
      <p className="mt-1 text-[12.5px] text-[var(--color-ink-2)]">As tabelas do funil ainda não existem no banco de dados. Nada foi perdido; o restante do módulo funciona normalmente.</p>
    </div>
  )
}
