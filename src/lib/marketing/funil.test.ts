import { describe, expect, it } from 'vitest'
import {
  alertasDoFunil, conversaoEntreEtapas, desempenhoPorArea, ETAPAS, ETAPAS_ABERTAS, lerOportunidade,
  MOTIVOS_PERDA, perdasPorMotivo, resumoDoFunil, tempoMedioPorEtapa,
  type Oportunidade, type Passagem,
} from './funil'

const HOJE = new Date('2026-12-15T12:00:00Z')
const ID = '11111111-1111-4111-8111-111111111111'

function op(p: Partial<Oportunidade> = {}): Oportunidade {
  return {
    id: 'o1', nome: 'Maria', empresa: null, telefone: null, email: null, data_entrada: '2026-12-10',
    canal_id: null, campanha_id: null, servico_juridico: null, responsavel_id: null,
    valor_estimado: null, valor_proposta: null, valor_contratado: null, probabilidade: null,
    proxima_acao: null, proxima_acao_data: null, ultimo_contato_em: null,
    etapa: 'novo_contato', etapa_desde: '2026-12-10T10:00:00Z',
    motivo_perda: null, motivo_perda_detalhe: null, data_fechamento: null,
    cliente_id: null, contrato_id: null, observacoes: null, created_at: '2026-12-10T10:00:00Z', ...p,
  }
}

describe('etapas do funil', () => {
  it('são as 14 etapas definidas, na ordem do funil', () => {
    expect(ETAPAS).toHaveLength(14)
    expect(ETAPAS[0]).toBe('novo_contato')
    expect(ETAPAS).toContain('follow_up_futuro')
  })
  it('etapas abertas não incluem fechado, perdido nem desqualificado', () => {
    for (const e of ['contrato_fechado', 'contrato_perdido', 'lead_desqualificado']) expect(ETAPAS_ABERTAS).not.toContain(e)
  })
  it('há 11 motivos de perda', () => expect(MOTIVOS_PERDA).toHaveLength(11))
})

describe('lerOportunidade (validação, mesma regra do banco)', () => {
  it('criar exige o nome', () => {
    expect(lerOportunidade({}, 'criar').ok).toBe(false)
    expect(lerOportunidade({ nome: '  ' }, 'criar').ok).toBe(false)
    expect(lerOportunidade({ nome: 'Maria' }, 'criar').ok).toBe(true)
  })
  it('comercial não vincula cliente nem contrato (só o sócio, que enxerga o financeiro)', () => {
    for (const campo of ['cliente_id', 'contrato_id']) {
      const corpo = { nome: 'x', [campo]: '11111111-1111-4111-8111-111111111111' }
      expect(lerOportunidade(corpo, 'criar', 'comercial').ok).toBe(false)
      expect(lerOportunidade(corpo, 'criar', 'socio').ok).toBe(true)
    }
    expect(lerOportunidade({ nome: 'x', cliente_id: null }, 'criar', 'comercial').ok).toBe(false)
    expect(lerOportunidade({ nome: 'x', canal_id: '11111111-1111-4111-8111-111111111111' }, 'criar', 'comercial').ok).toBe(true)
  })
  it('rejeita etapa fora da lista', () => {
    expect(lerOportunidade({ nome: 'x', etapa: 'inventada' }, 'criar').ok).toBe(false)
  })
  it('perder SEM motivo é recusado', () => {
    const r = lerOportunidade({ etapa: 'contrato_perdido' }, 'editar')
    expect(r.ok).toBe(false)
    expect(!r.ok && r.erro).toMatch(/motivo/i)
  })
  it('desqualificar também exige motivo', () => {
    expect(lerOportunidade({ etapa: 'lead_desqualificado' }, 'editar').ok).toBe(false)
    expect(lerOportunidade({ etapa: 'lead_desqualificado', motivo_perda: 'falta_interesse' }, 'editar').ok).toBe(true)
  })
  it('motivo "outro" exige justificativa', () => {
    expect(lerOportunidade({ etapa: 'contrato_perdido', motivo_perda: 'outro' }, 'editar').ok).toBe(false)
    expect(lerOportunidade({ etapa: 'contrato_perdido', motivo_perda: 'outro', motivo_perda_detalhe: 'Mudou de cidade' }, 'editar').ok).toBe(true)
  })
  it('motivo fora da lista é recusado', () => {
    expect(lerOportunidade({ etapa: 'contrato_perdido', motivo_perda: 'xyz' }, 'editar').ok).toBe(false)
  })
  it('fechar exige o valor contratado (zero é um valor informado)', () => {
    expect(lerOportunidade({ etapa: 'contrato_fechado' }, 'editar').ok).toBe(false)
    expect(lerOportunidade({ etapa: 'contrato_fechado', valor_contratado: 0 }, 'editar').ok).toBe(true)
    expect(lerOportunidade({ etapa: 'contrato_fechado', valor_contratado: 4500 }, 'editar').ok).toBe(true)
  })
  it('em etapa aberta o motivo de perda é descartado (nunca gravado junto)', () => {
    const r = lerOportunidade({ etapa: 'reuniao_agendada', motivo_perda: 'preco' }, 'editar')
    expect(r.ok && r.dados.motivo_perda).toBeNull()
  })
  it('valores negativos e probabilidade fora de 0–100 são recusados', () => {
    expect(lerOportunidade({ nome: 'x', valor_proposta: -1 }, 'criar').ok).toBe(false)
    expect(lerOportunidade({ nome: 'x', probabilidade: 101 }, 'criar').ok).toBe(false)
    expect(lerOportunidade({ nome: 'x', probabilidade: 0 }, 'criar').ok).toBe(true)
  })
  it('ids precisam ser UUID e datas, AAAA-MM-DD', () => {
    expect(lerOportunidade({ nome: 'x', campanha_id: 'abc' }, 'criar').ok).toBe(false)
    expect(lerOportunidade({ nome: 'x', campanha_id: ID }, 'criar').ok).toBe(true)
    expect(lerOportunidade({ nome: 'x', proxima_acao_data: '15/12/2026' }, 'criar').ok).toBe(false)
  })
  it('editar só devolve os campos enviados (não zera o resto)', () => {
    const r = lerOportunidade({ telefone: '31999990000' }, 'editar')
    expect(r.ok && Object.keys(r.dados)).toEqual(['telefone'])
  })
  it('campos que o servidor controla são ignorados', () => {
    const r = lerOportunidade({ nome: 'x', criado_por: ID, etapa_desde: '2020-01-01', data_fechamento: '2020-01-01' }, 'criar')
    expect(r.ok && 'criado_por' in r.dados).toBe(false)
    expect(r.ok && 'etapa_desde' in r.dados).toBe(false)
    expect(r.ok && 'data_fechamento' in r.dados).toBe(false)
  })
})

describe('resumo do funil: nada que falta vira zero', () => {
  it('conta por etapa e separa abertas', () => {
    const r = resumoDoFunil([op({ id: 'a' }), op({ id: 'b', etapa: 'proposta_enviada' }), op({ id: 'c', etapa: 'contrato_fechado', valor_contratado: 3000 })])
    expect(r.total).toBe(3)
    expect(r.abertas).toBe(2)
    expect(r.porEtapa.novo_contato).toBe(1)
    expect(r.porEtapa.proposta_enviada).toBe(1)
    expect(r.porEtapa.reuniao_agendada).toBe(0)
  })
  it('sem oportunidades: valores são null, não 0', () => {
    const r = resumoDoFunil([])
    expect(r.total).toBe(0)
    expect(r.valorEstimadoAberto.valor).toBeNull()
    expect(r.valorContratado.valor).toBeNull()
  })
  it('estimado, proposto e contratado ficam separados e dizem quantos faltam', () => {
    const r = resumoDoFunil([
      op({ id: 'a', valor_estimado: 1000 }), op({ id: 'b', valor_estimado: null }),
      op({ id: 'c', etapa: 'contrato_fechado', valor_proposta: 5000, valor_contratado: 4000 }),
    ])
    expect(r.valorEstimadoAberto).toEqual({ valor: 1000, informados: 1, ausentes: 1 })
    expect(r.valorContratado.valor).toBe(4000)
    expect(r.valorPropostoAberto.valor).toBeNull() // só 'c' tem proposta e já foi fechada
  })
})

describe('conversão entre etapas (só com histórico real de passagens)', () => {
  const p = (oportunidade_id: string, etapa: string): Passagem => ({ oportunidade_id, etapa, entrou_em: '2026-12-01T00:00:00Z', saiu_em: null })
  it('conta quem chegou na etapa de origem e quantos seguiram', () => {
    const r = conversaoEntreEtapas([p('a', 'lead_qualificado'), p('a', 'reuniao_agendada'), p('b', 'lead_qualificado'), p('c', 'lead_qualificado')], 'lead_qualificado', 'reuniao_agendada')
    expect(r).toMatchObject({ disponivel: true, valor: (1 / 3) * 100, denominador: { valor: 3 } })
  })
  it('ninguém chegou na origem → indisponível, não 0%', () => {
    const r = conversaoEntreEtapas([p('a', 'novo_contato')], 'reuniao_realizada', 'proposta_enviada')
    expect(r.disponivel).toBe(false)
  })
  it('uma oportunidade que passa duas vezes pela mesma etapa conta uma vez', () => {
    const r = conversaoEntreEtapas([p('a', 'lead_qualificado'), p('a', 'lead_qualificado'), p('a', 'reuniao_agendada')], 'lead_qualificado', 'reuniao_agendada')
    expect(r).toMatchObject({ disponivel: true, valor: 100, denominador: { valor: 1 } })
  })
})

describe('tempo médio em cada etapa', () => {
  it('usa só permanências concluídas e informa quantas', () => {
    const r = tempoMedioPorEtapa([
      { oportunidade_id: 'a', etapa: 'novo_contato', entrou_em: '2026-12-01T00:00:00Z', saiu_em: '2026-12-03T00:00:00Z' },
      { oportunidade_id: 'b', etapa: 'novo_contato', entrou_em: '2026-12-01T00:00:00Z', saiu_em: '2026-12-05T00:00:00Z' },
      { oportunidade_id: 'c', etapa: 'novo_contato', entrou_em: '2026-12-01T00:00:00Z', saiu_em: null },
    ])
    expect(r.novo_contato).toEqual({ dias: 3, amostra: 2 })
  })
  it('etapa sem permanência concluída → null (não 0 dia)', () => {
    expect(tempoMedioPorEtapa([]).novo_contato).toBeNull()
  })
})

describe('análise de perdas', () => {
  const perdida = (id: string, motivo: string, extra: Partial<Oportunidade> = {}) =>
    op({ id, etapa: 'contrato_perdido', motivo_perda: motivo, ...extra })
  it('agrupa por motivo, ordenado do mais frequente, com percentual', () => {
    const r = perdasPorMotivo([perdida('a', 'preco'), perdida('b', 'preco'), perdida('c', 'concorrente'), op({ id: 'd' })])
    expect(r.total).toBe(3)
    expect(r.motivos[0]).toMatchObject({ motivo: 'preco', quantidade: 2 })
    expect(r.motivos[0].percentual).toBeCloseTo(66.67, 1)
  })
  it('valor perdido usa a proposta, senão a estimativa, e diz quantas não tinham valor', () => {
    const r = perdasPorMotivo([perdida('a', 'preco', { valor_proposta: 5000 }), perdida('b', 'preco', { valor_estimado: 2000 }), perdida('c', 'preco')])
    expect(r.valorPerdido).toEqual({ valor: 7000, informados: 2, ausentes: 1 })
  })
  it('sem perdas: total 0 e valor null', () => {
    const r = perdasPorMotivo([op()])
    expect(r.total).toBe(0)
    expect(r.motivos).toEqual([])
    expect(r.valorPerdido.valor).toBeNull()
  })
  it('desqualificados entram na análise, separados dos perdidos', () => {
    const r = perdasPorMotivo([perdida('a', 'preco'), op({ id: 'b', etapa: 'lead_desqualificado', motivo_perda: 'servico_incompativel' })])
    expect(r.total).toBe(2)
    expect(r.perdidos).toBe(1)
    expect(r.desqualificados).toBe(1)
  })
})

describe('desempenho por área jurídica', () => {
  it('taxa de fechamento = fechados ÷ (fechados + perdidos), com denominador', () => {
    const r = desempenhoPorArea([
      op({ id: 'a', servico_juridico: 'Trabalhista', etapa: 'contrato_fechado', valor_contratado: 3000 }),
      op({ id: 'b', servico_juridico: 'Trabalhista', etapa: 'contrato_perdido', motivo_perda: 'preco' }),
      op({ id: 'c', servico_juridico: 'Trabalhista' }),
    ])
    const t = r.find(x => x.area === 'Trabalhista')!
    expect(t.total).toBe(3)
    expect(t.fechados).toBe(1)
    expect(t.taxaFechamento).toMatchObject({ disponivel: true, valor: 50, denominador: { valor: 2 } })
    expect(t.honorariosContratados.valor).toBe(3000)
  })
  it('área sem nenhum negócio decidido → taxa indisponível, não 0%', () => {
    const [t] = desempenhoPorArea([op({ servico_juridico: 'Cível' })])
    expect(t.taxaFechamento.disponivel).toBe(false)
    expect(t.honorariosContratados.valor).toBeNull()
  })
  it('oportunidade sem área vai para "Não informada"', () => {
    const [t] = desempenhoPorArea([op()])
    expect(t.area).toBe('Não informada')
  })
  it('ticket médio só com contratos fechados que têm valor', () => {
    const [t] = desempenhoPorArea([
      op({ id: 'a', servico_juridico: 'X', etapa: 'contrato_fechado', valor_contratado: 1000 }),
      op({ id: 'b', servico_juridico: 'X', etapa: 'contrato_fechado', valor_contratado: 3000 }),
    ])
    expect(t.ticketMedio).toBe(2000)
  })
})

describe('alertas do funil (fatos observáveis, sem culpa)', () => {
  const cfg = { dias_lead_sem_contato: 3, dias_proposta_sem_retorno: 7 }
  it('lead novo sem nenhum contato há mais de 3 dias', () => {
    const a = alertasDoFunil([op({ data_entrada: '2026-12-10' })], cfg, HOJE)
    expect(a.map(x => x.tipo)).toContain('lead_sem_contato')
  })
  it('lead de ontem ainda está no prazo', () => {
    expect(alertasDoFunil([op({ data_entrada: '2026-12-14' })], cfg, HOJE)).toEqual([])
  })
  it('lead com contato registrado não alerta', () => {
    const a = alertasDoFunil([op({ data_entrada: '2026-12-01', ultimo_contato_em: '2026-12-14T00:00:00Z', etapa: 'contato_realizado' })], cfg, HOJE)
    expect(a.map(x => x.tipo)).not.toContain('lead_sem_contato')
  })
  it('proposta enviada sem retorno há mais de 7 dias', () => {
    const a = alertasDoFunil([op({ etapa: 'proposta_enviada', etapa_desde: '2026-12-01T00:00:00Z' })], cfg, HOJE)
    expect(a.map(x => x.tipo)).toContain('proposta_sem_retorno')
  })
  it('contato depois do envio da proposta zera o alerta', () => {
    const a = alertasDoFunil([op({ etapa: 'proposta_enviada', etapa_desde: '2026-12-01T00:00:00Z', ultimo_contato_em: '2026-12-13T00:00:00Z' })], cfg, HOJE)
    expect(a.map(x => x.tipo)).not.toContain('proposta_sem_retorno')
  })
  it('próxima ação vencida', () => {
    const a = alertasDoFunil([op({ etapa: 'em_negociacao', ultimo_contato_em: '2026-12-14T00:00:00Z', proxima_acao: 'Ligar', proxima_acao_data: '2026-12-12' })], cfg, HOJE)
    expect(a.map(x => x.tipo)).toContain('proxima_acao_vencida')
  })
  it('próxima ação no dia de hoje não está vencida', () => {
    const a = alertasDoFunil([op({ etapa: 'em_negociacao', ultimo_contato_em: '2026-12-14T00:00:00Z', proxima_acao: 'Ligar', proxima_acao_data: '2026-12-15' })], cfg, HOJE)
    expect(a.map(x => x.tipo)).not.toContain('proxima_acao_vencida')
  })
  it('oportunidade encerrada nunca alerta', () => {
    expect(alertasDoFunil([op({ etapa: 'contrato_perdido', motivo_perda: 'preco', data_entrada: '2026-01-01', proxima_acao_data: '2026-01-02' })], cfg, HOJE)).toEqual([])
  })
  it('a mensagem descreve o fato e cita a pessoa, sem atribuir culpa', () => {
    const [a] = alertasDoFunil([op({ nome: 'Maria Souza', data_entrada: '2026-12-01' })], cfg, HOJE)
    expect(a.mensagem).toContain('Maria Souza')
    expect(a.mensagem).not.toMatch(/culpa|negligên|falha d[oe]/i)
  })
})

import { honorariosRecebidos } from './funil'

describe('honorários recebidos (vêm das cobranças pagas, nunca do que foi contratado)', () => {
  const fechada = (p: Partial<Oportunidade> = {}) => op({ etapa: 'contrato_fechado', valor_contratado: 5000, ...p })
  const cob = (p: object) => ({ cliente_id: 'cl1', contrato_id: null as string | null, valor_pago: null as number | null, ...p })

  it('oportunidade não fechada → não se aplica', () => {
    expect(honorariosRecebidos(op({ cliente_id: 'cl1' }), [cob({ valor_pago: 100 })])).toEqual({ valor: null, criterio: 'nao_fechada' })
  })
  it('fechada sem cliente vinculado → não dá para saber (null, não 0)', () => {
    expect(honorariosRecebidos(fechada(), [cob({ valor_pago: 100 })])).toEqual({ valor: null, criterio: 'sem_vinculo' })
  })
  it('cliente vinculado sem nenhuma cobrança paga → null (não 0)', () => {
    expect(honorariosRecebidos(fechada({ cliente_id: 'cl1' }), [cob({ valor_pago: null })])).toEqual({ valor: null, criterio: 'cliente' })
  })
  it('contrato vinculado: soma só as cobranças pagas daquele contrato', () => {
    const r = honorariosRecebidos(fechada({ cliente_id: 'cl1', contrato_id: 'ct1' }), [
      cob({ contrato_id: 'ct1', valor_pago: 300 }), cob({ contrato_id: 'ct1', valor_pago: 200 }), cob({ contrato_id: 'outro', valor_pago: 999 }),
    ])
    expect(r).toEqual({ valor: 500, criterio: 'contrato' })
  })
  it('sem contrato, usa o cliente e avisa que o critério é mais amplo', () => {
    const r = honorariosRecebidos(fechada({ cliente_id: 'cl1' }), [cob({ valor_pago: 400 }), cob({ cliente_id: 'cl2', valor_pago: 999 })])
    expect(r).toEqual({ valor: 400, criterio: 'cliente' })
  })
  it('pago zero é dado real quando a cobrança foi paga com 0 — mas cobrança sem pagamento não conta', () => {
    expect(honorariosRecebidos(fechada({ cliente_id: 'cl1' }), [cob({ valor_pago: 0 })]).valor).toBe(0)
  })
})
