import { requireRole } from '@/lib/auth/guards'
import { createClient } from '@/lib/supabase/server'
import { MARKETING_PAPEIS } from '@/lib/marketing/acesso'
import { ehTabelaAusente } from '@/lib/marketing/api'
import type { Campanha, Canal, ConfigMarketing, Historico, Investimento, Orcamento, PerfilMarketing, Resposta, Solicitacao } from '@/lib/marketing/tipos'
import type { CobrancaPaga, Interacao, Oportunidade, Passagem } from '@/lib/marketing/funil'
import MarketingPage from './MarketingPage'
import ComercialPage from './ComercialPage'
import { AvisoAguardandoAtivacao, AvisoErroCarregamento } from './Avisos'

export const metadata = { title: 'Marketing & Inteligência Comercial — PEDV' }

const LIMITES_PADRAO = { dias_lead_sem_contato: 3, dias_proposta_sem_retorno: 7 }

export default async function Page() {
  // Sócios e comercial entram; o proxy já barra os demais.
  const { profile } = await requireRole([...MARKETING_PAPEIS])
  const supabase = await createClient()

  const [ops, inters, etapas, perfis] = await Promise.all([
    supabase.from('marketing_oportunidades').select('*').order('created_at', { ascending: false }),
    supabase.from('marketing_oportunidade_interacoes').select('*').order('data_interacao', { ascending: false }).limit(2000),
    supabase.from('marketing_oportunidade_etapas').select('oportunidade_id, etapa, entrou_em, saiu_em').limit(20000),
    supabase.from('profiles').select('id, nome').eq('ativo', true).neq('role', 'cliente').order('nome'),
  ])
  const funilAusente = [ops, inters, etapas].some(r => ehTabelaAusente(r.error))
  const funilComErro = !funilAusente && [ops, inters, etapas].some(r => r.error)
  const oportunidades = (funilAusente || funilComErro ? [] : ops.data ?? []) as Oportunidade[]
  const interacoes = (funilAusente || funilComErro ? [] : inters.data ?? []) as Interacao[]
  const passagens = (funilAusente || funilComErro ? [] : etapas.data ?? []) as Passagem[]
  const pessoas = (perfis.data ?? []) as PerfilMarketing[]

  // ── Comercial: só funil e análise de perdas/áreas. Nenhum dado financeiro de marketing. ──
  if (profile.role !== 'socio') {
    if (funilAusente) return <div className="internal-page"><AvisoAguardandoAtivacao /></div>
    if (funilComErro) return <div className="internal-page"><AvisoErroCarregamento /></div>
    const [camps, cans] = await Promise.all([
      supabase.from('marketing_campanhas_comercial').select('id, nome, canal_id'),
      supabase.from('marketing_canais_comercial').select('id, nome'),
    ])
    return (
      <div className="internal-page">
        <ComercialPage
          oportunidades={oportunidades} interacoes={interacoes} passagens={passagens}
          campanhas={(camps.data ?? []) as Array<{ id: string; nome: string; canal_id: string }>}
          canais={(cans.data ?? []) as Array<{ id: string; nome: string }>}
          perfis={pessoas} limites={LIMITES_PADRAO} hoje={new Date()}
        />
      </div>
    )
  }

  // ── Sócios ──
  const [canais, campanhas, investimentos, orcamentos, solicitacoes, respostas, config, historico, clientes, cobrancas] = await Promise.all([
    supabase.from('marketing_canais').select('*').order('nome'),
    supabase.from('marketing_campanhas').select('*').order('created_at', { ascending: false }),
    supabase.from('marketing_investimentos').select('*').order('data', { ascending: false }),
    supabase.from('marketing_orcamentos').select('*').order('aprovado_em', { ascending: false }),
    supabase.from('marketing_solicitacoes').select('*').order('created_at', { ascending: false }),
    supabase.from('marketing_solicitacao_respostas').select('*').order('created_at'),
    supabase.from('marketing_config').select('chave, valor, descricao'),
    supabase.from('marketing_historico').select('*').order('em', { ascending: false }).limit(300),
    supabase.from('clientes').select('id, nome').eq('ativo', true).order('nome'),
    supabase.from('cobrancas').select('cliente_id, contrato_id, valor_pago').not('valor_pago', 'is', null),
  ])

  const erros = [canais, campanhas, investimentos, orcamentos, solicitacoes, respostas, config, historico].map(r => r.error).filter(Boolean)
  if (erros.some(e => ehTabelaAusente(e))) return <div className="internal-page"><AvisoAguardandoAtivacao /></div>
  if (erros.length || funilComErro) return <div className="internal-page"><AvisoErroCarregamento /></div>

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
        perfis={pessoas}
        oportunidades={oportunidades}
        interacoes={interacoes}
        passagens={passagens}
        clientes={((clientes.data ?? []) as Array<{ id: string; nome: string }>)}
        cobrancasPagas={((cobrancas.data ?? []) as CobrancaPaga[]).map(c => ({ ...c, valor_pago: c.valor_pago === null ? null : Number(c.valor_pago) }))}
        funilAtivo={!funilAusente}
      />
    </div>
  )
}
