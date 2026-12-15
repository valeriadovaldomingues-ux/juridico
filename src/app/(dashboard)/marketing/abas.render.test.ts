/**
 * Renderiza as telas da Fase 2 e 3 no servidor (sem navegador) e confere o TEXTO visto pelo usuário.
 * Regras: sem dado → "Não informado"/"Indisponível", nunca R$ 0,00; comercial não vê dado financeiro de marketing.
 */
import { describe, expect, it, vi } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => {} }) }))

import Funil from './Funil'
import AnaliseFunil from './AnaliseFunil'
import Simulador from './Simulador'
import Analista from './Analista'
import Integracoes from './Integracoes'
import ComercialPage from './ComercialPage'
import type { Oportunidade } from '@/lib/marketing/funil'

const HOJE = new Date('2026-12-15T12:00:00Z')
const op = (p: Partial<Oportunidade> = {}): Oportunidade => ({
  id: Math.random().toString(36).slice(2), nome: 'Maria Souza', empresa: null, telefone: null, email: null, data_entrada: '2026-12-14',
  canal_id: null, campanha_id: null, servico_juridico: null, responsavel_id: null, valor_estimado: null, valor_proposta: null,
  valor_contratado: null, probabilidade: null, proxima_acao: null, proxima_acao_data: null, ultimo_contato_em: null,
  etapa: 'novo_contato', etapa_desde: '2026-12-14T10:00:00Z', motivo_perda: null, motivo_perda_detalhe: null, data_fechamento: null,
  cliente_id: null, contrato_id: null, observacoes: null, created_at: '2026-12-14T10:00:00Z', ...p,
})
const base = { interacoes: [], campanhas: [], canais: [], perfis: [], clientes: null, cobrancasPagas: null, limites: { dias_lead_sem_contato: 3, dias_proposta_sem_retorno: 7 }, hoje: HOJE }
const funil = (oportunidades: Oportunidade[]) => renderToStaticMarkup(createElement(Funil, { ...base, oportunidades }))

describe('Funil comercial', () => {
  it('vazio: mostra as 14 etapas, "Não informado" e nenhum R$ 0,00', () => {
    const h = funil([])
    for (const e of ['Novo contato', 'Reunião agendada', 'Proposta enviada', 'Contrato fechado', 'Contrato perdido', 'Lead desqualificado', 'Follow-up futuro']) expect(h).toContain(e)
    expect(h).toContain('Não informado')
    expect(h).not.toContain('R$')
    expect(h).toContain('Nova oportunidade')
  })
  it('mostra o cartão da oportunidade na etapa certa', () => {
    expect(funil([op({ etapa: 'proposta_enviada', servico_juridico: 'Trabalhista' })])).toMatch(/Maria Souza[\s\S]*Trabalhista/)
  })
  it('honorário contratado aparece em reais; proposto ausente continua "Não informado"', () => {
    const h = funil([op({ etapa: 'contrato_fechado', valor_contratado: 3000 })])
    expect(h).toContain('3.000,00')
    expect(h).toContain('Não informado')
  })
  it('lead sem contato há mais de 3 dias gera pendência com a pessoa citada', () => {
    const h = funil([op({ data_entrada: '2026-12-01' })])
    expect(h).toContain('Pendências do funil')
    expect(h).toContain('Maria Souza entrou há')
  })
  it('sócio sem vínculo não recebe lista de clientes na tela do comercial (clientes null)', () => {
    expect(funil([op()])).not.toContain('Cliente cadastrado')
  })
})

describe('Perdas e áreas', () => {
  const render = (oportunidades: Oportunidade[]) => renderToStaticMarkup(createElement(AnaliseFunil, { oportunidades, passagens: [], cobrancasPagas: null }))
  it('sem dados: não inventa percentuais', () => {
    const h = render([])
    expect(h).toContain('Nenhuma perda ou desqualificação registrada ainda')
    expect(h).toContain('Nenhuma oportunidade cadastrada')
    expect(h).not.toContain('R$ 0')
    expect(h).toContain('Indisponível')
  })
  it('perda por preço aparece com o rótulo e a contagem', () => {
    const h = render([op({ etapa: 'contrato_perdido', motivo_perda: 'preco', valor_proposta: 5000 }), op({ etapa: 'contrato_perdido', motivo_perda: 'preco' })])
    expect(h).toContain('Preço')
    expect(h).toContain('2 (100%)')
    expect(h).toContain('5.000,00')
    expect(h).toContain('1 perda(s) sem valor informado')
  })
  it('área sem negócio decidido → taxa Indisponível, não 0%', () => {
    const h = render([op({ servico_juridico: 'Cível' })])
    expect(h).toContain('Cível')
    expect(h).toContain('Indisponível')
    expect(h).not.toContain('0%')
  })
  it('com cobranças pagas, mostra o recebido separado do contratado', () => {
    const o = op({ etapa: 'contrato_fechado', valor_contratado: 5000, cliente_id: 'cl1' })
    const h = renderToStaticMarkup(createElement(AnaliseFunil, { oportunidades: [o], passagens: [], cobrancasPagas: [{ cliente_id: 'cl1', contrato_id: null, valor_pago: 1200 }] }))
    expect(h).toContain('efetivamente recebidos')
    expect(h).toContain('1.200,00')
  })
})

describe('Simulador', () => {
  it('antes de digitar um valor não mostra resultado nenhum', () => {
    const h = renderToStaticMarkup(createElement(Simulador, { canais: [], campanhas: [], investimentos: [] }))
    expect(h).toContain('não uma previsão')
    expect(h).not.toContain('Premissas usadas')
  })
})

describe('Analista Estratégico', () => {
  it('sem dado nenhum: declara o limite e não afirma nada', () => {
    const h = renderToStaticMarkup(createElement(Analista, { campanhas: [], investimentos: [], oportunidades: [], hoje: HOJE }))
    expect(h).toContain('Nenhum dado informado ainda')
    expect(h).toContain('nenhum dado sai para serviço externo')
    expect(h).not.toContain('Hipóteses')
  })
})

describe('Integrações', () => {
  it('diz que nada está conectado e não promete o ChatGPT Ads', () => {
    const h = renderToStaticMarkup(createElement(Integracoes, { canais: [], campanhas: [], investimentos: [] }))
    expect(h).toContain('Nenhuma plataforma está conectada ainda')
    expect(h).toContain('Disponibilidade não verificada')
    expect(h).toContain('Meta Ads')
    expect(h).toContain('Importar gastos por planilha')
  })
})

describe('Área do comercial', () => {
  const h = renderToStaticMarkup(createElement(ComercialPage, { interacoes: base.interacoes, campanhas: base.campanhas, canais: base.canais, perfis: base.perfis, limites: base.limites, hoje: base.hoje, oportunidades: [op()], passagens: [] }))
  it('mostra o funil', () => {
    expect(h).toContain('Funil comercial')
    expect(h).toContain('Maria Souza')
  })
  it('não mostra nada de investimento, orçamento, auditoria nem simulador', () => {
    for (const proibido of ['Orçamento', 'Investimento', 'Auditoria', 'Simulador', 'Canais e orçamento', 'Solicitações']) expect(h).not.toContain(proibido)
  })
})
