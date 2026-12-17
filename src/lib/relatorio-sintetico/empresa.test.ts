import { describe, expect, it } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { bancoFalso } from '@/lib/kanban/testing/banco'
import { PDFDocument } from 'pdf-lib'
import { montarRelatorioSintetico, montarRelatorioSinteticoDaEmpresa, type RelatorioSintetico } from './dados'
import { gerarRelatorioSinteticoPdf, linhaDeTrabalho } from './pdf'

const ACME = '11111111-1111-4111-8111-111111111111'
const OUTRA = '22222222-2222-4222-8222-222222222222'

function banco() {
  return bancoFalso({
    clientes: [
      { id: ACME, nome: 'ACME INDÚSTRIA LTDA' },
      { id: OUTRA, nome: 'OUTRA EMPRESA LTDA' },
    ],
    processos: [
      { id: 'p1', cliente_id: ACME, numero_processo: '5000001-11.2024.8.13.0024', titulo: 'AÇÃO DE COBRANÇA', area_direito: 'civil', status: 'ativo', advogado_caso_id: 'u1', observacoes: null },
      { id: 'p2', cliente_id: ACME, numero_processo: '5000002-22.2023.8.13.0024', titulo: 'EXECUÇÃO', area_direito: 'civil', status: 'arquivado', advogado_caso_id: null, observacoes: null },
      { id: 'p3', cliente_id: OUTRA, numero_processo: '5000003-33.2022.8.13.0024', titulo: 'TRABALHISTA', area_direito: 'trabalhista', status: 'ativo', advogado_caso_id: null, observacoes: null },
      { id: 'p4', cliente_id: ACME, numero_processo: '5000004-44.2021.8.13.0024', titulo: 'AÇÃO BAIXADA', area_direito: 'civil', status: 'encerrado', advogado_caso_id: null, observacoes: null },
      { id: 'p6', cliente_id: ACME, numero_processo: '5000006-66.2025.8.13.0024', titulo: 'AÇÃO SUBSTABELECIDA', area_direito: 'civil', status: 'substabelecido', advogado_caso_id: null, observacoes: null },
      { id: 'p5', cliente_id: ACME, numero_processo: '5000005-55.2025.8.13.0024', titulo: 'AÇÃO SUSPENSA', area_direito: 'civil', status: 'suspenso', advogado_caso_id: null, observacoes: null },
    ],
    partes_processo: [
      { processo_id: 'p1', pessoa_nome: 'FULANO DE TAL', tipo_parte: 'reu', observacoes: null },
      { processo_id: 'p3', pessoa_nome: 'BELTRANO', tipo_parte: 'reu', observacoes: null },
    ],
    processo_andamentos: [
      { processo_id: 'p1', data_andamento: '2026-11-05', tipo: 'decisao', titulo: 'Decisão', descricao: 'Sentença de procedência.' },
      { processo_id: 'p3', data_andamento: '2026-11-06', tipo: 'despacho', titulo: 'Despacho', descricao: 'Do outro cliente.' },
    ],
    profiles: [{ id: 'u1', nome: 'Cristiano Pessoa' }],
    agenda_items: [
      { id: 'a1', processo_id: 'p1', tipo: 'audiencia', titulo: 'Audiência de instrução', status: 'pendente', data_inicio: '2027-01-20', prazo_final: null, responsavel: 'Cristiano Pessoa' },
      { id: 'a2', processo_id: 'p1', tipo: 'prazo', titulo: 'Contestar', status: 'pendente', data_inicio: '2026-12-01', prazo_final: '2026-12-05', responsavel: null },
      { id: 'a3', processo_id: 'p1', tipo: 'tarefa', titulo: 'Tarefa concluída', status: 'concluido', data_inicio: '2026-11-20', prazo_final: null, responsavel: null },
      { id: 'a4', processo_id: 'p1', tipo: 'tarefa', titulo: 'Tarefa cancelada', status: 'cancelado', data_inicio: '2026-12-02', prazo_final: null, responsavel: null },
      { id: 'a5', processo_id: 'p3', tipo: 'tarefa', titulo: 'Tarefa de outro cliente', status: 'pendente', data_inicio: '2026-12-20', prazo_final: null, responsavel: null },
    ],
    kanban_tasks: [
      { id: 't1', processo_id: 'p1', titulo: 'Revisar minuta', status: 'a_fazer', prazo: null, responsavel: 'Débora Brito', arquivado: false, agenda_item_id: null },
      { id: 't2', processo_id: 'p1', titulo: 'Cartão repetido da audiência', status: 'a_fazer', prazo: '2027-01-19', responsavel: null, arquivado: false, agenda_item_id: 'a1' },
      { id: 't3', processo_id: 'p1', titulo: 'Cartão arquivado', status: 'a_fazer', prazo: null, responsavel: null, arquivado: true, agenda_item_id: null },
      { id: 't4', processo_id: 'p1', titulo: 'Cartão concluído', status: 'concluido', prazo: '2026-11-25', responsavel: null, arquivado: false, agenda_item_id: null },
    ],
    consultorias: [
      { id: 'k1', cliente_id: ACME, titulo: 'Política de benefícios 2027', area: 'Trabalhista', status: 'concluida', descricao: 'Revisão anual da política.', responsavel_id: 'u1', data_pedido: '2026-12-08' },
      { id: 'k2', cliente_id: ACME, titulo: 'Contrato de locação', area: null, status: 'em_andamento', descricao: null, responsavel_id: null, data_pedido: '2026-12-10' },
      { id: 'k3', cliente_id: ACME, titulo: 'Consultoria arquivada', area: null, status: 'arquivada', descricao: null, responsavel_id: null, data_pedido: '2026-11-01' },
      { id: 'k4', cliente_id: OUTRA, titulo: 'Consultoria de outra empresa', area: null, status: 'concluida', descricao: null, responsavel_id: null, data_pedido: '2026-12-01' },
    ],
    agenda_time_entries: [
      { id: 'h1', consultoria_id: 'k1', usa_duracao_manual: true, duracao_manual_minutos: 30, duracao_calculada_minutos: null, valor_hora: 500, valor_total: 250 },
      { id: 'h2', consultoria_id: 'k1', usa_duracao_manual: false, duracao_manual_minutos: null, duracao_calculada_minutos: 45, valor_hora: 500, valor_total: 375 },
      { id: 'h3', consultoria_id: 'k4', usa_duracao_manual: true, duracao_manual_minutos: 99, duracao_calculada_minutos: null },
    ],
  }).db as unknown as SupabaseClient
}

describe('relatório sintético por empresa (cliente)', () => {
  it('traz só os processos da empresa escolhida, com partes e andamentos', async () => {
    const r = await montarRelatorioSinteticoDaEmpresa(banco(), ACME, new Date('2026-12-11T12:00:00Z'))
    expect(r?.pessoa).toBe('ACME INDÚSTRIA LTDA')
    expect(r?.processos.map(p => p.id)).toEqual(['p1', 'p5']) // ativo primeiro; arquivado e baixado (encerrado) ficam de fora
    const p1 = r!.processos[0]
    expect(p1.partes.map(x => x.nome)).toEqual(['FULANO DE TAL'])
    expect(p1.andamentos.map(a => a.descricao)).toEqual(['Sentença de procedência.'])
    expect(p1.advogado).toBe('Cristiano Pessoa')
    expect(p1.qualificacaoDaPessoa).toBeNull()
    expect(JSON.stringify(r)).not.toMatch(/BELTRANO|outro cliente/i)
  })

  it('processo arquivado, baixado (encerrado) ou substabelecido nunca entra no relatório; suspenso continua', async () => {
    const r = await montarRelatorioSinteticoDaEmpresa(banco(), ACME)
    const ids = r!.processos.map(p => p.id)
    expect(ids).not.toContain('p6') // substabelecido: não acompanhamos mais
    expect(ids).not.toContain('p2') // arquivado
    expect(ids).not.toContain('p4') // encerrado (baixado)
    expect(ids).toContain('p5')     // suspenso segue em andamento
    expect(JSON.stringify(r)).not.toMatch(/5000002-22|5000004-44|AÇÃO BAIXADA/)
  })

  it('relatório por pessoa também deixa de fora o arquivado e o baixado', async () => {
    const db = bancoFalso({
      pessoas: [{ id: 'pe1', nome: 'FULANO DE TAL' }],
      partes_processo: [
        { processo_id: 'p1', pessoa_id: 'pe1', pessoa_nome: 'FULANO DE TAL', tipo_parte: 'autor', observacoes: null },
        { processo_id: 'p2', pessoa_id: 'pe1', pessoa_nome: 'FULANO DE TAL', tipo_parte: 'autor', observacoes: null },
        { processo_id: 'p4', pessoa_id: 'pe1', pessoa_nome: 'FULANO DE TAL', tipo_parte: 'autor', observacoes: null },
      ],
      processos: [
        { id: 'p1', numero_processo: '1', titulo: 'ATIVO', area_direito: 'civil', status: 'ativo', observacoes: null },
        { id: 'p2', numero_processo: '2', titulo: 'ARQUIVADO', area_direito: 'civil', status: 'arquivado', observacoes: null },
        { id: 'p4', numero_processo: '4', titulo: 'BAIXADO', area_direito: 'civil', status: 'encerrado', observacoes: null },
      ],
    }).db as unknown as SupabaseClient
    const r = await montarRelatorioSintetico(db, 'pe1')
    expect(r?.processos.map(p => p.id)).toEqual(['p1'])
  })

  it('empresa sem processos gera relatório vazio', async () => {
    const db = bancoFalso({ clientes: [{ id: ACME, nome: 'ACME' }] }).db as unknown as SupabaseClient
    const r = await montarRelatorioSinteticoDaEmpresa(db, ACME)
    expect(r).toMatchObject({ pessoa: 'ACME', processos: [] })
  })

  it('empresa que não existe devolve null', async () => {
    expect(await montarRelatorioSinteticoDaEmpresa(banco(), '33333333-3333-4333-8333-333333333333')).toBeNull()
  })
})

describe('relatório da empresa: consultorias', () => {
  it('lista as consultorias da empresa (menos arquivadas), da mais nova à mais antiga, com tempo e responsável', async () => {
    const r = await montarRelatorioSinteticoDaEmpresa(banco(), ACME)
    expect(r?.consultorias?.map(c => c.titulo)).toEqual(['Contrato de locação', 'Política de benefícios 2027'])
    expect(r?.consultorias?.[1]).toMatchObject({ situacao: 'Concluída', area: 'Trabalhista', dataPedido: '08/12/2026', responsavel: 'Cristiano Pessoa', minutos: 75, descricao: 'Revisão anual da política.' })
    expect(r?.consultorias?.[0]).toMatchObject({ situacao: 'Em andamento', minutos: 0, responsavel: null })
  })

  it('nunca leva valor em dinheiro nem horas de outra consultoria', async () => {
    const r = await montarRelatorioSinteticoDaEmpresa(banco(), ACME)
    expect(JSON.stringify(r)).not.toMatch(/valor_hora|valor_total|\b500\b|\b375\b|\b99\b|outra empresa/i)
  })

  it('empresa sem consultorias traz lista vazia', async () => {
    const r = await montarRelatorioSinteticoDaEmpresa(banco(), OUTRA)
    expect(r?.consultorias?.map(c => c.titulo)).toEqual(['Consultoria de outra empresa'])
    const db = bancoFalso({ clientes: [{ id: ACME, nome: 'ACME' }] }).db as unknown as SupabaseClient
    expect((await montarRelatorioSinteticoDaEmpresa(db, ACME))?.consultorias).toEqual([])
  })
})

describe('PDF com consultorias', () => {
  const base: RelatorioSintetico = { pessoa: 'ACME', processos: [], emitidoEm: new Date('2026-12-11T12:00:00Z') }
  const consultoria = (i: number) => ({ titulo: `Consultoria ${i}`, situacao: 'Concluída', area: 'Trabalhista', dataPedido: '08/12/2026', responsavel: 'Débora Brito', minutos: 90, descricao: 'Texto da orientação. '.repeat(30) })

  it('gera o PDF mesmo sem processos, só com consultorias, e cresce com elas', async () => {
    const poucas = await PDFDocument.load(await gerarRelatorioSinteticoPdf({ ...base, consultorias: [consultoria(1)] }, { rotuloNome: 'Cliente' }))
    const muitas = await PDFDocument.load(await gerarRelatorioSinteticoPdf({ ...base, consultorias: Array.from({ length: 25 }, (_, i) => consultoria(i)) }, { rotuloNome: 'Cliente' }))
    expect(poucas.getPageCount()).toBeGreaterThanOrEqual(1)
    expect(muitas.getPageCount()).toBeGreaterThan(poucas.getPageCount())
  })

  it('sem processos e sem consultorias ainda gera o PDF', async () => {
    const pdf = await PDFDocument.load(await gerarRelatorioSinteticoPdf({ ...base, consultorias: [] }, { rotuloNome: 'Cliente' }))
    expect(pdf.getPageCount()).toBe(1)
  })
})

describe('relatório da empresa: o que está sendo feito em cada processo', () => {
  it('separa o que está em aberto (por data, sem data por último) do que foi concluído, sem repetir nem trazer cancelado/arquivado/outro cliente', async () => {
    const r = await montarRelatorioSinteticoDaEmpresa(banco(), ACME)
    const p1 = r!.processos.find(p => p.id === 'p1')!
    expect(p1.trabalho?.emAberto.map(t => t.titulo)).toEqual(['Contestar', 'Audiência de instrução', 'Revisar minuta'])
    expect(p1.trabalho?.emAberto[0]).toMatchObject({ tipo: 'Prazo', data: '05/12/2026', dataIso: '2026-12-05' })
    expect(p1.trabalho?.emAberto[2]).toMatchObject({ tipo: 'Tarefa', data: null, responsavel: 'Débora Brito' })
    expect(p1.trabalho?.concluidos.map(t => t.titulo)).toEqual(['Cartão concluído', 'Tarefa concluída'])
    expect(JSON.stringify(r)).not.toMatch(/Tarefa cancelada|Cartão arquivado|Tarefa de outro cliente|Cartão repetido/)
    expect(r!.processos.find(p => p.id === 'p5')!.trabalho).toEqual({ emAberto: [], concluidos: [] })
  })

  it('o último andamento é o mais recente', async () => {
    const r = await montarRelatorioSinteticoDaEmpresa(banco(), ACME)
    expect(r!.processos[0].andamentos[0]).toMatchObject({ data: '05/11/2026', tipo: 'Decisão' })
  })

  it('o PDF com esses dados é gerado, mesmo com muita coisa em aberto', async () => {
    const r = await montarRelatorioSinteticoDaEmpresa(banco(), ACME)
    const muitos = Array.from({ length: 40 }, (_, i) => ({ tipo: 'Tarefa', titulo: `Tarefa ${i}`, data: null, dataIso: null, responsavel: null }))
    r!.processos[0].trabalho = { emAberto: muitos, concluidos: muitos.slice(0, 8) }
    const pdf = await PDFDocument.load(await gerarRelatorioSinteticoPdf(r!, { rotuloNome: 'Cliente' }))
    expect(pdf.getPageCount()).toBeGreaterThanOrEqual(1)
  })
})

describe('linha de prazo/tarefa no PDF', () => {
  const vencido = { tipo: 'Prazo', titulo: 'Apelação', data: '01/12/2026', dataIso: '2026-12-01', responsavel: 'Débora Brito' }
  it('marca como vencido só o que está em aberto', () => {
    expect(linhaDeTrabalho(vencido, '2026-12-11')).toBe('Prazo — Apelação (01/12/2026) — Débora Brito [VENCIDO]')
    expect(linhaDeTrabalho(vencido)).toBe('Prazo — Apelação (01/12/2026) — Débora Brito')
  })
})
