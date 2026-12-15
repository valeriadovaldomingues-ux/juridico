import { describe, expect, it } from 'vitest'
import { analisar, AMOSTRA_MINIMA } from './analista'
import type { CampanhaPainel, InvestimentoPainel } from './painel'
import type { Oportunidade } from './funil'

const HOJE = new Date('2026-12-15T12:00:00Z')
const camp = (p: Partial<CampanhaPainel> = {}): CampanhaPainel => ({
  id: 'c1', nome: 'Meta — Raio-X', canal_id: 'k1', status: 'ativa', leads: null, leads_qualificados: null, reunioes: null,
  propostas: null, contratos: null, receita_gerada: null, nao_aplicavel: [], metricas_atualizadas_em: null, ...p,
})
const inv = (p: Partial<InvestimentoPainel> = {}): InvestimentoPainel => ({ campanha_id: 'c1', canal_id: 'k1', data: '2026-12-02', valor: 100, situacao: 'informado', ...p })
const op = (p: Partial<Oportunidade> = {}): Oportunidade => ({
  id: Math.random().toString(), nome: 'X', empresa: null, telefone: null, email: null, data_entrada: '2026-12-01', canal_id: null, campanha_id: null,
  servico_juridico: null, responsavel_id: null, valor_estimado: null, valor_proposta: null, valor_contratado: null, probabilidade: null,
  proxima_acao: null, proxima_acao_data: null, ultimo_contato_em: null, etapa: 'novo_contato', etapa_desde: '2026-12-01T00:00:00Z',
  motivo_perda: null, motivo_perda_detalhe: null, data_fechamento: null, cliente_id: null, contrato_id: null, observacoes: null,
  created_at: '2026-12-01T00:00:00Z', ...p,
})
const perdida = (motivo: string) => op({ etapa: 'contrato_perdido', motivo_perda: motivo })
const fechada = () => op({ etapa: 'contrato_fechado', valor_contratado: 3000 })

describe('Analista Estratégico (regras, sem IA externa)', () => {
  it('sem nenhum dado: não inventa nada e avisa', () => {
    const r = analisar({ campanhas: [], investimentos: [], oportunidades: [], hoje: HOJE })
    expect(r.achados).toEqual([])
    expect(r.limites.join(' ')).toMatch(/nenhum dado/i)
  })

  it('todo achado tem tipo, texto e evidência preenchidos', () => {
    const r = analisar({ campanhas: [camp()], investimentos: [inv()], oportunidades: [perdida('preco')], hoje: HOJE })
    expect(r.achados.length).toBeGreaterThan(0)
    for (const a of r.achados) {
      expect(['fato', 'hipotese', 'recomendacao']).toContain(a.tipo)
      expect(a.texto.length).toBeGreaterThan(5)
      expect(a.evidencia.length).toBeGreaterThan(5)
    }
  })

  it('FATO: motivo de perda mais frequente, com contagem real', () => {
    const r = analisar({ campanhas: [], investimentos: [], oportunidades: [perdida('preco'), perdida('preco'), perdida('concorrente')], hoje: HOJE })
    const f = r.achados.find(a => a.tipo === 'fato' && /Preço/.test(a.texto))
    expect(f?.texto).toMatch(/2 de 3/)
  })

  it('poucas decisões → nenhuma hipótese, e o limite é declarado', () => {
    const ops = [perdida('preco'), perdida('preco'), perdida('preco'), fechada()]
    const r = analisar({ campanhas: [], investimentos: [], oportunidades: ops, hoje: HOJE })
    expect(r.achados.filter(a => a.tipo === 'hipotese')).toEqual([])
    expect(r.limites.join(' ')).toContain(`${AMOSTRA_MINIMA}`)
  })

  it('amostra suficiente e motivo dominante → hipótese rotulada como não comprovada', () => {
    const ops = [...Array(6).fill(0).map(() => perdida('preco')), perdida('concorrente'), fechada(), fechada(), fechada()]
    const r = analisar({ campanhas: [], investimentos: [], oportunidades: ops, hoje: HOJE })
    const h = r.achados.find(a => a.tipo === 'hipotese')
    expect(h?.texto).toMatch(/hipótese/i)
    expect(h?.texto).toMatch(/não comprovad/i)
  })

  it('FATO: campanha ativa sem resultado registrado; RECOMENDAÇÃO: registrar', () => {
    const r = analisar({ campanhas: [camp()], investimentos: [], oportunidades: [], hoje: HOJE })
    expect(r.achados.some(a => a.tipo === 'fato' && /Meta — Raio-X/.test(a.texto))).toBe(true)
    expect(r.achados.some(a => a.tipo === 'recomendacao' && /regist/i.test(a.texto))).toBe(true)
  })

  it('FATO: lançamentos não validados, com quantidade', () => {
    const r = analisar({ campanhas: [camp({ metricas_atualizadas_em: '2026-12-14T00:00:00Z' })], investimentos: [inv(), inv({ valor: 50 })], oportunidades: [], hoje: HOJE })
    expect(r.achados.some(a => a.tipo === 'fato' && /2 lançamento/.test(a.texto))).toBe(true)
  })

  it('NUNCA recomenda mexer em verba (decisão é dos sócios)', () => {
    const ops = [...Array(8).fill(0).map(() => perdida('preco')), fechada(), fechada(), fechada()]
    const r = analisar({ campanhas: [camp({ leads: 0 })], investimentos: [inv({ valor: 5000 })], oportunidades: ops, hoje: HOJE })
    const todos = r.achados.map(a => `${a.texto} ${a.evidencia}`).join(' ')
    expect(todos).not.toMatch(/(aument|reduz|cort|dobr|pausar|suspend|investir mais|migrar)\w*[^.]{0,30}(investimento|orçamento|verba|campanha)/i)
    for (const a of r.achados.filter(x => x.tipo === 'recomendacao')) expect(a.texto).not.toMatch(/\b(deve|devem|precisa) (aument|reduz|cort)/i)
  })

  it('ordem: fatos antes de hipóteses antes de recomendações', () => {
    const ops = [...Array(6).fill(0).map(() => perdida('preco')), perdida('concorrente'), fechada(), fechada(), fechada()]
    const r = analisar({ campanhas: [camp()], investimentos: [], oportunidades: ops, hoje: HOJE })
    const ordem = r.achados.map(a => a.tipo)
    const rank = { fato: 0, hipotese: 1, recomendacao: 2 } as const
    expect(ordem).toEqual([...ordem].sort((x, y) => rank[x] - rank[y]))
  })

  it('não cita valor em reais que não exista nos dados', () => {
    const r = analisar({ campanhas: [camp({ nome: 'ABC' })], investimentos: [], oportunidades: [], hoje: HOJE })
    expect(r.achados.map(a => a.texto).join(' ')).not.toMatch(/R\$\s?\d/)
  })
})
