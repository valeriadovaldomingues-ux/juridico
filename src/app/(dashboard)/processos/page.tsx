import { createClient } from '@/lib/supabase/server'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { Plus, Scale } from 'lucide-react'
import ProcessosTable from './ProcessosTable'
import { requireRole } from '@/lib/auth/guards'
import { POR_PAGINA, hrefPagina, paginaPedida, resumoPagina } from '@/lib/processos/paginacao'

const botaoPagina = 'px-3 py-1.5 rounded-lg border border-[var(--color-border)] bg-white font-semibold hover:bg-[var(--color-surface-warm)] transition-colors'

export default async function ProcessosPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(['estagiario', 'administrativo', 'advogado', 'gerente', 'socio'])

  const params = await searchParams
  const supabase = await createClient()

  // `nome` vem das sugestões da busca: só os processos daquele cliente/parte (nome exato).
  const nome = (params.nome ?? '').trim()
  const campos = '*, cliente:clientes(id, nome), partes_processo(id, pessoa_nome, tipo_parte)'
  // O desempate por id evita que um processo se repita ou suma entre uma página e outra.
  let query = (nome
    ? supabase.rpc('processos_por_nome', { p_nome: nome }, { count: 'exact' }).select(campos)
    : supabase.from('processos').select(campos, { count: 'exact' })
  ).order('created_at', { ascending: false }).order('id')

  // Busca geral: título, nº do processo, nome do cliente/partes e CPF/CNPJ (com ou sem
  // pontuação, sem diferenciar acento/maiúscula). `titulo` segue valendo para links antigos.
  const busca = nome ? '' : (params.q ?? params.titulo ?? '').trim()
  let buscaLimitada = false
  if (busca) {
    const { data: ids } = await supabase.rpc('processos_ids_busca', { q: busca })
    const lista = (ids ?? []) as string[]
    buscaLimitada = lista.length >= 300
    query = query.in('id', lista.length > 0 ? lista : ['00000000-0000-0000-0000-000000000000'])
  }
  // Encerrados e arquivados ficam ocultos por padrão (pedido da Valéria, 13/10/2026). Aparecem se a
  // pessoa marcar "Ver encerrados e arquivados", ou quando está procurando (texto, nº) ou filtrando
  // por um status — aí a lista tem que achar o processo mesmo que ele esteja encerrado.
  const verEncerrados = params.encerrados === '1'
  const procurando = !!(nome || busca || params.numero || params.status)
  if (!verEncerrados && !procurando) query = query.not('status', 'in', '("encerrado","arquivado")')
  if (params.numero) query = query.ilike('numero_processo', `%${params.numero}%`)
  if (params.area_direito) query = query.eq('area_direito', params.area_direito)
  if (params.status) query = query.eq('status', params.status)

  const pagina = paginaPedida(params.pagina)
  const inicio = (pagina - 1) * POR_PAGINA
  const { data: processos, count, error } = await query.range(inicio, inicio + POR_PAGINA - 1)
  // Página que deixou de existir (endereço antigo, processos excluídos): volta para a primeira.
  if (error?.code === 'PGRST103') redirect(hrefPagina(new URLSearchParams(params).toString(), 1))
  const total = count ?? processos?.length ?? 0
  const { paginas, de, ate } = resumoPagina(total, pagina)
  const { count: ocultos } = await supabase
    .from('processos').select('id', { count: 'exact', head: true }).in('status', ['encerrado', 'arquivado'])

  return (
    <div className="internal-page space-y-6">
      <div className="relative overflow-hidden rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] px-5 py-5 sm:px-7 sm:py-6 shadow-[0_18px_48px_rgba(13,34,53,0.06)]">
        <div className="absolute inset-y-0 right-0 w-1/2 bg-gradient-to-l from-[var(--color-petrol-light)] to-transparent pointer-events-none" />
        <div className="relative flex items-start justify-between gap-4 flex-col sm:flex-row">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-[var(--color-copper)] mb-2">
            Gestão processual
          </p>
          <h1 className="font-brand text-[34px] font-semibold text-[var(--color-ink)] tracking-tight leading-none">
            Processos
          </h1>
          <p className="text-[13px] text-[var(--color-ink-3)] mt-2 flex items-center gap-1.5">
            <Scale size={12} />
            {total.toLocaleString('pt-BR')} registro{total !== 1 ? 's' : ''}
            {buscaLimitada && <span className="text-amber-700"> · mostrando os 300 primeiros — refine a busca</span>}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
        <Link
          href="/processos/relatorio-sintetico"
          className="flex items-center gap-2 px-4 py-3 border border-[var(--color-border)] bg-white hover:bg-[var(--color-surface-warm)] text-[var(--color-ink-2)] text-[13px] font-semibold rounded-xl transition-colors"
        >
          Relatório por pessoa
        </Link>
        <Link
          href="/processos/novo"
          className="flex items-center gap-2 px-4 py-3 bg-[var(--color-sidebar)] hover:bg-[var(--color-petrol)] text-white text-[13px] font-semibold rounded-xl transition-colors shadow-sm"
        >
          <Plus size={15} />
          Novo Processo
        </Link>
        </div>
        </div>
      </div>
      <div className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] shadow-[0_12px_36px_rgba(13,34,53,0.05)] overflow-hidden">
        <ProcessosTable processos={processos ?? []} totalEncerrados={ocultos ?? 0} />
        {paginas > 1 && (
          <nav aria-label="Páginas da lista" className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-t border-[var(--color-border)] text-[13px] text-[var(--color-ink-2)]">
            <span>
              Mostrando {de.toLocaleString('pt-BR')} a {ate.toLocaleString('pt-BR')} de {total.toLocaleString('pt-BR')}
            </span>
            <div className="flex items-center gap-2">
              {pagina > 1 && (
                <Link href={hrefPagina(new URLSearchParams(params).toString(), pagina - 1)} className={botaoPagina}>
                  ← Anterior
                </Link>
              )}
              <span className="px-1 text-[var(--color-ink-3)]">Página {pagina} de {paginas}</span>
              {pagina < paginas && (
                <Link href={hrefPagina(new URLSearchParams(params).toString(), pagina + 1)} className={botaoPagina}>
                  Próxima →
                </Link>
              )}
            </div>
          </nav>
        )}
      </div>
    </div>
  )
}
