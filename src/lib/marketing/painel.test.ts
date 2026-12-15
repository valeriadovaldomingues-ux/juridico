import { describe, expect, it } from 'vitest'
import {
  alertasDeCampanhas, estadoDoCampo, investimentoDaCampanha, orcamentoAprovado,
  situacaoOrcamento, solicitacaoEmAtraso, somar,
  type CampanhaPainel, type InvestimentoPainel,
} from './painel'

const HOJE = new Date('2026-12-15T12:00:00Z')

function camp(p: Partial<CampanhaPainel> = {}): CampanhaPainel {
  return {
    id: 'c1', nome: 'Meta — Raio-X Trabalhista', canal_id: 'k1', status: 'ativa',
    leads: null, leads_qualificados: null, reunioes: null, propostas: null, contratos: null,
    receita_gerada: null, nao_aplicavel: [], metricas_atualizadas_em: null, ...p,
  }
}
const inv = (p: Partial<InvestimentoPainel> = {}): InvestimentoPainel =>
  ({ campanha_id: 'c1', canal_id: 'k1', data: '2026-12-02', valor: 100, situacao: 'informado', ...p })

describe('estado de cada campo (zero ≠ não informado ≠ não se aplica)', () => {
  it('null → não informado', () => expect(estadoDoCampo(camp(), 'leads')).toBe('nao_informado'))
  it('0 → zero (é um dado)', () => expect(estadoDoCampo(camp({ leads: 0 }), 'leads')).toBe('zero'))
  it('valor → informado', () => expect(estadoDoCampo(camp({ leads: 7 }), 'leads')).toBe('informado'))
  it('listado em nao_aplicavel → não aplicável, mesmo vazio', () => {
    expect(estadoDoCampo(camp({ nao_aplicavel: ['leads'] }), 'leads')).toBe('nao_aplicavel')
  })
})

describe('somar: total só dos informados, dizendo quantos faltam', () => {
  it('soma e conta ausentes', () => {
    expect(somar([10, null, 5])).toEqual({ valor: 15, informados: 2, ausentes: 1 })
  })
  it('tudo ausente → valor null (nunca 0)', () => {
    expect(somar([null, null])).toEqual({ valor: null, informados: 0, ausentes: 2 })
  })
  it('lista vazia → null', () => expect(somar([]).valor).toBeNull())
  it('zeros informados somam 0 (dado real)', () => expect(somar([0, 0]).valor).toBe(0))
})

describe('investimento da campanha', () => {
  it('sem lançamentos → null (não informado), não 0', () => {
    expect(investimentoDaCampanha([], 'c1')).toEqual({ valor: null, lancamentos: 0, validados: 0 })
  })
  it('soma lançamentos e ignora estornados', () => {
    const r = investimentoDaCampanha([inv({ valor: 100 }), inv({ valor: 50, situacao: 'validado' }), inv({ valor: 999, situacao: 'estornado' })], 'c1')
    expect(r).toEqual({ valor: 150, lancamentos: 2, validados: 1 })
  })
  it('só considera a campanha pedida', () => {
    expect(investimentoDaCampanha([inv({ campanha_id: 'outra' })], 'c1').valor).toBeNull()
  })
})

describe('orçamento aprovado do mês', () => {
  const o = (valor: number, aprovado_em: string, canal_id: string | null = null) =>
    ({ mes: '2026-12-01', canal_id, valor_aprovado: valor, aprovado_em })
  it('vale a aprovação mais recente (as anteriores ficam só no histórico)', () => {
    expect(orcamentoAprovado([o(3000, '2026-12-01T10:00:00Z'), o(5000, '2026-12-10T10:00:00Z')], '2026-12-01', null)).toBe(5000)
  })
  it('separa total do mês e canal', () => {
    const lista = [o(5000, '2026-12-01T00:00:00Z'), o(2000, '2026-12-01T00:00:00Z', 'k1')]
    expect(orcamentoAprovado(lista, '2026-12-01', 'k1')).toBe(2000)
    expect(orcamentoAprovado(lista, '2026-12-01', null)).toBe(5000)
  })
  it('mês sem aprovação → null (não é orçamento zero)', () => {
    expect(orcamentoAprovado([o(5000, '2026-12-01T00:00:00Z')], '2027-01-01', null)).toBeNull()
  })
})

describe('situação do orçamento', () => {
  it('sem orçamento aprovado', () => expect(situacaoOrcamento(null, 100, 80).situacao).toBe('sem_orcamento'))
  it('dentro do limite', () => expect(situacaoOrcamento(1000, 500, 80)).toMatchObject({ situacao: 'ok', percentual: 50, saldo: 500 }))
  it('próximo do limite no percentual configurado', () => expect(situacaoOrcamento(1000, 800, 80).situacao).toBe('proximo_limite'))
  it('ultrapassado', () => expect(situacaoOrcamento(1000, 1200, 80)).toMatchObject({ situacao: 'ultrapassado', saldo: -200 }))
  it('nada gasto informado → utilizado desconhecido, sem inventar 0%', () => {
    expect(situacaoOrcamento(1000, null, 80)).toMatchObject({ situacao: 'sem_gasto_informado', percentual: null, saldo: null })
  })
})

describe('alertas (só fatos observáveis, sem culpar ninguém)', () => {
  const cfg = { dias_sem_atualizacao: 7 }
  it('campanha ativa nunca atualizada', () => {
    const a = alertasDeCampanhas([camp()], [], cfg, HOJE)
    expect(a.map(x => x.tipo)).toContain('sem_atualizacao')
  })
  it('atualizada há mais de 7 dias gera alerta; há 3 dias não', () => {
    expect(alertasDeCampanhas([camp({ metricas_atualizadas_em: '2026-12-01T00:00:00Z' })], [], cfg, HOJE).map(x => x.tipo)).toContain('sem_atualizacao')
    expect(alertasDeCampanhas([camp({ metricas_atualizadas_em: '2026-12-12T00:00:00Z' })], [], cfg, HOJE).map(x => x.tipo)).not.toContain('sem_atualizacao')
  })
  it('campanha encerrada não gera alerta de atualização', () => {
    expect(alertasDeCampanhas([camp({ status: 'encerrada' })], [], cfg, HOJE).map(x => x.tipo)).not.toContain('sem_atualizacao')
  })
  it('investimento sem validação do financeiro', () => {
    const a = alertasDeCampanhas([camp({ metricas_atualizadas_em: '2026-12-14T00:00:00Z' })], [inv()], cfg, HOJE)
    expect(a.map(x => x.tipo)).toContain('investimento_sem_validacao')
  })
  it('investimento e nenhum lead informado', () => {
    const a = alertasDeCampanhas([camp({ leads: 0, metricas_atualizadas_em: '2026-12-14T00:00:00Z' })], [inv()], cfg, HOJE)
    expect(a.map(x => x.tipo)).toContain('investimento_sem_lead')
  })
  it('leads não informados NÃO equivalem a "nenhum lead"', () => {
    const a = alertasDeCampanhas([camp({ leads: null, metricas_atualizadas_em: '2026-12-14T00:00:00Z' })], [inv()], cfg, HOJE)
    expect(a.map(x => x.tipo)).not.toContain('investimento_sem_lead')
  })
  it('leads sem reunião e reuniões sem contrato', () => {
    const base = { metricas_atualizadas_em: '2026-12-14T00:00:00Z' }
    expect(alertasDeCampanhas([camp({ ...base, leads: 5, reunioes: 0 })], [], cfg, HOJE).map(x => x.tipo)).toContain('leads_sem_reuniao')
    expect(alertasDeCampanhas([camp({ ...base, reunioes: 3, contratos: 0 })], [], cfg, HOJE).map(x => x.tipo)).toContain('reunioes_sem_contrato')
  })
  it('a mensagem descreve o fato e não atribui culpa', () => {
    const [a] = alertasDeCampanhas([camp()], [], cfg, HOJE)
    expect(a.mensagem).toMatch(/Meta — Raio-X Trabalhista/)
    expect(a.mensagem).not.toMatch(/culpa|negligên|responsável pelo erro|falhou/i)
  })
})

describe('solicitação em atraso (calculada, não gravada)', () => {
  const s = (p: object) => ({ prazo: '2026-12-10', status: 'pendente', ...p })
  it('prazo vencido e sem resposta → em atraso', () => expect(solicitacaoEmAtraso(s({}), HOJE)).toBe(true))
  it('prazo no dia de hoje → ainda no prazo', () => expect(solicitacaoEmAtraso(s({ prazo: '2026-12-15' }), HOJE)).toBe(false))
  it('respondida ou concluída nunca está em atraso', () => {
    expect(solicitacaoEmAtraso(s({ status: 'respondida' }), HOJE)).toBe(false)
    expect(solicitacaoEmAtraso(s({ status: 'concluida' }), HOJE)).toBe(false)
  })
  it('sem prazo nunca está em atraso', () => expect(solicitacaoEmAtraso(s({ prazo: null }), HOJE)).toBe(false))
})

import { consolidar } from './painel'

describe('consolidar: indicadores só com campanhas em que as duas pontas estão informadas', () => {
  const A = camp({ id: 'A', nome: 'A', leads: 10, reunioes: 4, contratos: 2, receita_gerada: 6000 })
  const B = camp({ id: 'B', nome: 'B', leads: null, reunioes: null, contratos: null, receita_gerada: null })
  const invs = [inv({ campanha_id: 'A', valor: 100 }), inv({ campanha_id: 'B', valor: 900 })]

  it('investimento total soma todas as campanhas', () => {
    expect(consolidar([A, B], invs).investimento).toBe(1000)
  })
  it('custo por lead usa só a campanha A (B não tem leads) e diz a base', () => {
    const r = consolidar([A, B], invs).indicadores.custoPorLead
    expect(r.indicador).toMatchObject({ disponivel: true, valor: 10 })
    expect(r.base).toEqual({ consideradas: 1, total: 2 })
  })
  it('ROAS e ROI só com A (receita informada)', () => {
    const c = consolidar([A, B], invs).indicadores
    expect(c.roas.indicador).toMatchObject({ disponivel: true, valor: 60 })
    expect(c.roi.indicador).toMatchObject({ disponivel: true, valor: 5900 })
  })
  it('somas do funil ignoram o que não foi informado e dizem quantas campanhas faltam', () => {
    const f = consolidar([A, B], invs).funil
    expect(f.leads).toEqual({ valor: 10, informados: 1, ausentes: 1 })
  })
  it('nenhuma campanha com as duas pontas → indisponível, com motivo', () => {
    const r = consolidar([B], invs).indicadores.custoPorLead
    expect(r.indicador.disponivel).toBe(false)
    expect(r.base.consideradas).toBe(0)
  })
  it('sem campanhas: nada é zero', () => {
    const c = consolidar([], [])
    expect(c.investimento).toBeNull()
    expect(c.funil.leads.valor).toBeNull()
    expect(c.indicadores.custoPorLead.indicador.disponivel).toBe(false)
  })
  it('taxa de conversão (contratos ÷ leads) informa o denominador', () => {
    const r = consolidar([A], invs).indicadores.conversao.indicador
    expect(r).toMatchObject({ disponivel: true, valor: 20, denominador: { rotulo: 'leads', valor: 10 } })
  })
})
