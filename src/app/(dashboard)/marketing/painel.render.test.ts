/**
 * Renderiza o painel no servidor (sem navegador) e confere o TEXTO que a sócia veria.
 * Regra: sem dado → "Não informado"/"Indisponível", nunca R$ 0,00; zero só quando registrado.
 */
import { describe, expect, it, vi } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => {} }) }))

import MarketingPage, { type MarketingProps } from './MarketingPage'
import type { Campanha } from '@/lib/marketing/tipos'

const CANAL = { id: 'k1', nome: 'Meta Ads — Instagram e Facebook', tipo: 'meta_ads', paga: true, situacao: 'em_analise', responsavel_id: null, fonte_informacoes: null, observacoes: null, updated_at: '2026-12-15T00:00:00Z', atualizado_por: null }

function props(sobre: Partial<MarketingProps> = {}): MarketingProps {
  return { usuarioId: 'u1', canais: [CANAL], campanhas: [], investimentos: [], orcamentos: [], solicitacoes: [], respostas: [], config: [], historico: [], perfis: [],
    oportunidades: [], interacoes: [], passagens: [], clientes: [], cobrancasPagas: [], funilAtivo: true, ...sobre }
}
const html = (p: MarketingProps) => renderToStaticMarkup(createElement(MarketingPage, p))

const CAMP: Campanha = {
  id: 'c1', canal_id: 'k1', nome: 'Raio-X', objetivo: null, servico_juridico: null, publico_alvo: null, regiao: null, responsavel_id: null,
  agencia_prestador: null, data_inicio: null, data_prevista_fim: null, orcamento_diario: null, orcamento_total: null, status: 'ativa',
  impressoes: null, alcance: null, cliques: null, leads: null, leads_qualificados: null, reunioes: null, propostas: null, contratos: null,
  receita_gerada: null, nao_aplicavel: [], metricas_fonte: null, metricas_atualizadas_em: null, metricas_atualizadas_por: null,
  criativos: null, link_plataforma: null, observacoes: null, updated_at: '2026-12-15T00:00:00Z',
}

describe('painel sem nenhum dado', () => {
  const h = html(props())
  it('mostra "Não informado" e nunca R$ 0,00', () => {
    expect(h).toContain('Não informado')
    expect(h).not.toContain('R$')
    expect(h).toContain('Indisponível')
  })
  it('explica o estado vazio', () => expect(h).toContain('Ainda não há campanhas cadastradas'))
  it('não inventa campanhas ativas', () => expect(h).toContain('Nenhuma cadastrada'))
})

describe('painel com campanha sem resultados', () => {
  it('campanha ativa sem investimento nem leads: continua "Não informado" e gera alerta de atualização', () => {
    const h = html(props({ campanhas: [CAMP] }))
    expect(h).not.toContain('R$ 0,00')
    expect(h).toContain('nenhum resultado foi registrado')
  })
})

describe('painel com dados registrados', () => {
  it('zero informado aparece como zero; investimento aparece em reais', () => {
    const c = { ...CAMP, leads: 0, metricas_atualizadas_em: new Date().toISOString() }
    const h = html(props({ campanhas: [c], investimentos: [{ id: 'i1', campanha_id: 'c1', canal_id: 'k1', data: new Date().toISOString().slice(0, 10), valor: 500, descricao: null, fonte: 'manual', situacao: 'informado', validado_por: null, validado_em: null, estorno_motivo: null, criado_por: null, created_at: '2026-12-15T00:00:00Z' }] }))
    expect(h).toContain('R$')
    expect(h).toContain('500,00')
    expect(h).toContain('registra investimento e 0 leads')
  })
})
