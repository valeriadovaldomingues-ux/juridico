import { redirect } from 'next/navigation'
import { requireAuth } from '@/lib/auth/guards'
import { rotaLiberadaParaUsuario } from '@/lib/auth/acesso-por-usuario'
import { createClient } from '@/lib/supabase/server'
import { todasAsLinhas } from '@/lib/supabase/todas-as-linhas'
import { TIPO_TEM_PRAZO } from '../agenda/agenda-types'
import { createClient as svcClient }  from '@supabase/supabase-js'

let _svc: ReturnType<typeof svcClient> | null = null
function getServiceClient() {
  if (_svc) return _svc
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return null
  _svc = svcClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } })
  return _svc
}
import RelatoriosPage from './RelatoriosPage'

export default async function RelatoriosRoute() {
  // Relatórios: gerente e sócio, mais pessoas liberadas individualmente (ex.: Tuane) — ver
  // src/lib/auth/acesso-por-usuario.ts. O financeiro (e a aba Horas, com valores) é só do sócio (verFinanceiro).
  const { profile, userId } = await requireAuth()
  if (!['gerente', 'socio'].includes(profile.role) && !rotaLiberadaParaUsuario('/relatorios', userId, profile.role)) {
    redirect('/dashboard')
  }
  const supabase = await createClient()

  const verFinanceiro = profile.role === 'socio'

  // Tudo é lido em blocos: num pedido só, o Supabase corta em 1.000 linhas e os totais saem errados.
  const [processos, agendaItems, publicacoes, kanbanTasks, { data: profiles }, lancamentos, timeEntries] = await Promise.all([
    todasAsLinhas((de, ate) => supabase
      .from('processos')
      .select('id, status, area_direito, created_at, advogado_responsavel_id, titulo, numero_processo, cliente:clientes(nome)')
      .order('created_at', { ascending: false }).order('id').range(de, ate)),
    todasAsLinhas((de, ate) => supabase
      .from('agenda_items')
      .select('id, titulo, tipo, status, data_inicio, prazo_final, prioridade, processo_id, processo:processos(titulo, numero_processo)')
      .in('tipo', Array.from(TIPO_TEM_PRAZO))
      .order('data_inicio').order('id').range(de, ate)),
    todasAsLinhas((de, ate) => supabase
      .from('publicacoes')
      .select('id, numero_processo, tribunal, data_publicacao, tipo_publicacao, created_at')
      .eq('status', 'nao_tratada')
      .order('created_at', { ascending: false }).order('id').range(de, ate)),
    todasAsLinhas((de, ate) => supabase
      .from('kanban_tasks')
      .select('id, titulo, status, tipo, created_at')
      .eq('arquivado', false)
      .order('created_at', { ascending: false }).order('id').range(de, ate)),
    supabase
      .from('profiles')
      .select('id, nome, role')
      .eq('ativo', true)
      .order('nome'),
    verFinanceiro
      ? todasAsLinhas((de, ate) => supabase.from('financeiro_lancamentos').select('tipo, valor, status, vencimento').neq('status', 'cancelado').order('id').range(de, ate))
      : null,
    verFinanceiro
      ? todasAsLinhas((de, ate) => supabase
          .from('agenda_time_entries')
          .select('id, cliente_id, processo_id, inicio_em, duracao_calculada_minutos, duracao_manual_minutos, usa_duracao_manual, cobravel, valor_total, status_cobranca, cliente:clientes(nome)')
          .order('inicio_em', { ascending: false }).order('id').range(de, ate))
      : null,
  ])

  return (
    <div className="internal-page">
      <RelatoriosPage
        processos={processos as any}
        agendaItems={agendaItems as any}
        publicacoes={publicacoes as any}
        kanbanTasks={kanbanTasks as any}
        profiles={(profiles ?? []) as any}
        lancamentos={lancamentos as any}
        timeEntries={timeEntries as any}
        role={profile.role}
      />
    </div>
  )
}
