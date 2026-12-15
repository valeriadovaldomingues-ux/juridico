import { requireRole } from '@/lib/auth/guards'
import { createClient } from '@/lib/supabase/server'
import { MARKETING_PAPEIS } from '@/lib/marketing/acesso'
import { ehTabelaAusente } from '@/lib/marketing/api'
import type { Campanha, Canal, ConfigMarketing, Historico, Investimento, Orcamento, PerfilMarketing, Resposta, Solicitacao } from '@/lib/marketing/tipos'
import MarketingPage from './MarketingPage'
import { AreaComercial, AvisoAguardandoAtivacao, AvisoErroCarregamento } from './Avisos'

export const metadata = { title: 'Marketing & Inteligência Comercial — PEDV' }

export default async function Page() {
  // Sócios e comercial entram; o proxy já barra os demais. Comercial não recebe nenhum dado financeiro.
  const { profile } = await requireRole([...MARKETING_PAPEIS])
  if (profile.role !== 'socio') {
    return <div className="internal-page"><AreaComercial /></div>
  }

  const supabase = await createClient()
  const [canais, campanhas, investimentos, orcamentos, solicitacoes, respostas, config, historico, perfis] = await Promise.all([
    supabase.from('marketing_canais').select('*').order('nome'),
    supabase.from('marketing_campanhas').select('*').order('created_at', { ascending: false }),
    supabase.from('marketing_investimentos').select('*').order('data', { ascending: false }),
    supabase.from('marketing_orcamentos').select('*').order('aprovado_em', { ascending: false }),
    supabase.from('marketing_solicitacoes').select('*').order('created_at', { ascending: false }),
    supabase.from('marketing_solicitacao_respostas').select('*').order('created_at'),
    supabase.from('marketing_config').select('chave, valor, descricao'),
    supabase.from('marketing_historico').select('*').order('em', { ascending: false }).limit(300),
    supabase.from('profiles').select('id, nome').eq('ativo', true).neq('role', 'cliente').order('nome'),
  ])

  const erros = [canais, campanhas, investimentos, orcamentos, solicitacoes, respostas, config, historico].map(r => r.error).filter(Boolean)
  if (erros.some(e => ehTabelaAusente(e))) return <div className="internal-page"><AvisoAguardandoAtivacao /></div>
  if (erros.length) return <div className="internal-page"><AvisoErroCarregamento /></div>

  return (
    <div className="internal-page">
      <MarketingPage
        usuarioId={profile.id}
        canais={(canais.data ?? []) as Canal[]}
        campanhas={(campanhas.data ?? []) as Campanha[]}
        investimentos={(investimentos.data ?? []) as Investimento[]}
        orcamentos={(orcamentos.data ?? []) as Orcamento[]}
        solicitacoes={(solicitacoes.data ?? []) as Solicitacao[]}
        respostas={(respostas.data ?? []) as Resposta[]}
        config={(config.data ?? []) as ConfigMarketing[]}
        historico={(historico.data ?? []) as Historico[]}
        perfis={(perfis.data ?? []) as PerfilMarketing[]}
      />
    </div>
  )
}
