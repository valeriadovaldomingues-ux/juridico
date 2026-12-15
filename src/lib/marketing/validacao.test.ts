import { describe, expect, it } from 'vitest'
import { lerCampanha, lerEstorno, lerInvestimento, lerOrcamento, lerSolicitacao } from './validacao'

const UUID = '11111111-1111-4111-8111-111111111111'

describe('lerCampanha', () => {
  it('criar exige nome e canal', () => {
    expect(lerCampanha({}, 'criar').ok).toBe(false)
    expect(lerCampanha({ nome: 'Meta — Raio-X', canal_id: 'nao-uuid' }, 'criar').ok).toBe(false)
    const r = lerCampanha({ nome: ' Meta — Raio-X ', canal_id: UUID }, 'criar')
    expect(r).toMatchObject({ ok: true, dados: { nome: 'Meta — Raio-X', canal_id: UUID } })
  })
  it('editar aceita só o que foi enviado (undefined = não mexe)', () => {
    const r = lerCampanha({ status: 'pausada' }, 'editar')
    expect(r).toEqual({ ok: true, dados: { status: 'pausada' } })
  })
  it('editar sem nenhum campo reconhecido é erro', () => {
    expect(lerCampanha({ campo_inventado: 1 }, 'editar').ok).toBe(false)
  })
  it('campos protegidos nunca passam (id, criado_por, metricas_atualizadas_em)', () => {
    const r = lerCampanha({ nome: 'x', canal_id: UUID, id: UUID, criado_por: UUID, metricas_atualizadas_em: '2020-01-01' }, 'criar')
    expect(r.ok && Object.keys(r.dados)).not.toContain('id')
    expect(r.ok && Object.keys(r.dados)).not.toContain('criado_por')
    expect(r.ok && Object.keys(r.dados)).not.toContain('metricas_atualizadas_em')
  })
  it('status fora da lista é recusado', () => {
    expect(lerCampanha({ status: 'rodando' }, 'editar').ok).toBe(false)
  })
  it('métrica: null limpa (volta a "não informado"), 0 é dado, negativo e fracionário são recusados', () => {
    expect(lerCampanha({ leads: null }, 'editar')).toEqual({ ok: true, dados: { leads: null } })
    expect(lerCampanha({ leads: 0 }, 'editar')).toEqual({ ok: true, dados: { leads: 0 } })
    expect(lerCampanha({ leads: -1 }, 'editar').ok).toBe(false)
    expect(lerCampanha({ leads: 2.5 }, 'editar').ok).toBe(false)
    expect(lerCampanha({ leads: '12' }, 'editar').ok).toBe(false)
  })
  it('string vazia em métrica não vira zero: é recusada', () => {
    expect(lerCampanha({ cliques: '' }, 'editar').ok).toBe(false)
  })
  it('valores em dinheiro aceitam decimais e recusam negativos', () => {
    expect(lerCampanha({ orcamento_total: 1500.5 }, 'editar')).toEqual({ ok: true, dados: { orcamento_total: 1500.5 } })
    expect(lerCampanha({ receita_gerada: -10 }, 'editar').ok).toBe(false)
  })
  it('leads qualificados não pode superar leads', () => {
    expect(lerCampanha({ leads: 3, leads_qualificados: 5 }, 'editar').ok).toBe(false)
  })
  it('datas em ISO; fim antes do início é recusado', () => {
    expect(lerCampanha({ data_inicio: '15/12/2026' }, 'editar').ok).toBe(false)
    expect(lerCampanha({ data_inicio: '2026-12-10', data_prevista_fim: '2026-12-01' }, 'editar').ok).toBe(false)
    expect(lerCampanha({ data_inicio: '2026-12-10', data_prevista_fim: '2026-12-31' }, 'editar').ok).toBe(true)
  })
  it('nao_aplicavel só aceita nomes de métricas conhecidas', () => {
    expect(lerCampanha({ nao_aplicavel: ['leads', 'cliques'] }, 'editar').ok).toBe(true)
    expect(lerCampanha({ nao_aplicavel: ['senha'] }, 'editar').ok).toBe(false)
  })
  it('link da plataforma só http(s)', () => {
    expect(lerCampanha({ link_plataforma: 'https://adsmanager.facebook.com/x' }, 'editar').ok).toBe(true)
    expect(lerCampanha({ link_plataforma: 'javascript:alert(1)' }, 'editar').ok).toBe(false)
  })
  it('corpo que não é objeto é recusado', () => {
    expect(lerCampanha(null, 'criar').ok).toBe(false)
    expect(lerCampanha('x', 'criar').ok).toBe(false)
    expect(lerCampanha([], 'criar').ok).toBe(false)
  })
})

describe('lerInvestimento', () => {
  const base = { canal_id: UUID, data: '2026-12-02', valor: 250 }
  it('aceita lançamento válido', () => expect(lerInvestimento(base).ok).toBe(true))
  it('valor é obrigatório (sem valor não vira zero) e não pode ser negativo', () => {
    expect(lerInvestimento({ ...base, valor: undefined }).ok).toBe(false)
    expect(lerInvestimento({ ...base, valor: null }).ok).toBe(false)
    expect(lerInvestimento({ ...base, valor: -1 }).ok).toBe(false)
  })
  it('valor 0 informado é aceito (dado real)', () => expect(lerInvestimento({ ...base, valor: 0 }).ok).toBe(true))
  it('exige canal e data válidos', () => {
    expect(lerInvestimento({ ...base, canal_id: undefined }).ok).toBe(false)
    expect(lerInvestimento({ ...base, data: 'ontem' }).ok).toBe(false)
  })
})

describe('estorno', () => {
  it('exige motivo', () => {
    expect(lerEstorno({}).ok).toBe(false)
    expect(lerEstorno({ motivo: '   ' }).ok).toBe(false)
    expect(lerEstorno({ motivo: 'Lançado em duplicidade' })).toEqual({ ok: true, dados: { motivo: 'Lançado em duplicidade' } })
  })
})

describe('lerOrcamento', () => {
  it('normaliza o mês para o dia 1', () => {
    expect(lerOrcamento({ mes: '2026-12', valor_aprovado: 5000 })).toMatchObject({ ok: true, dados: { mes: '2026-12-01' } })
    expect(lerOrcamento({ mes: '2026-12-17', valor_aprovado: 5000 })).toMatchObject({ ok: true, dados: { mes: '2026-12-01' } })
  })
  it('recusa mês inválido e valor negativo ou ausente', () => {
    expect(lerOrcamento({ mes: '2026-13', valor_aprovado: 1 }).ok).toBe(false)
    expect(lerOrcamento({ mes: '2026-12', valor_aprovado: -1 }).ok).toBe(false)
    expect(lerOrcamento({ mes: '2026-12' }).ok).toBe(false)
  })
  it('canal opcional (null = orçamento total do mês)', () => {
    expect(lerOrcamento({ mes: '2026-12', valor_aprovado: 1, canal_id: null })).toMatchObject({ ok: true, dados: { canal_id: null } })
    expect(lerOrcamento({ mes: '2026-12', valor_aprovado: 1, canal_id: 'x' }).ok).toBe(false)
  })
})

describe('lerSolicitacao', () => {
  it('assunto obrigatório; prioridade padrão média', () => {
    expect(lerSolicitacao({}).ok).toBe(false)
    expect(lerSolicitacao({ assunto: 'Quanto foi investido em dezembro?' })).toMatchObject({ ok: true, dados: { prioridade: 'media' } })
  })
  it('recusa prioridade e prazo inválidos', () => {
    expect(lerSolicitacao({ assunto: 'x', prioridade: 'maxima' }).ok).toBe(false)
    expect(lerSolicitacao({ assunto: 'x', prazo: 'amanha' }).ok).toBe(false)
  })
})

import { lerCanal, lerConfig, lerStatusSolicitacao } from './validacao'

describe('lerCanal', () => {
  it('editar: só campos permitidos', () => {
    expect(lerCanal({ situacao: 'ativo', observacoes: ' testar ' }, 'editar')).toEqual({ ok: true, dados: { situacao: 'ativo', observacoes: 'testar' } })
    expect(lerCanal({ situacao: 'voando' }, 'editar').ok).toBe(false)
    expect(lerCanal({ id: UUID }, 'editar').ok).toBe(false)
  })
  it('criar exige nome e vira tipo "outro" (os canais da lista já vêm cadastrados)', () => {
    expect(lerCanal({}, 'criar').ok).toBe(false)
    expect(lerCanal({ nome: 'Podcast' }, 'criar')).toMatchObject({ ok: true, dados: { nome: 'Podcast', tipo: 'outro' } })
  })
})

describe('lerStatusSolicitacao', () => {
  it('aceita os status que o usuário pode marcar; "em atraso" não existe (é calculado)', () => {
    expect(lerStatusSolicitacao({ status: 'em_andamento' }).ok).toBe(true)
    expect(lerStatusSolicitacao({ status: 'em_atraso' }).ok).toBe(false)
  })
})

describe('lerConfig', () => {
  it('só as chaves conhecidas, com valor positivo', () => {
    expect(lerConfig({ chave: 'dias_sem_atualizacao', valor: 10 }).ok).toBe(true)
    expect(lerConfig({ chave: 'qualquer', valor: 10 }).ok).toBe(false)
    expect(lerConfig({ chave: 'dias_sem_atualizacao', valor: 0 }).ok).toBe(false)
    expect(lerConfig({ chave: 'orcamento_alerta_percentual', valor: 150 }).ok).toBe(false)
  })
})
