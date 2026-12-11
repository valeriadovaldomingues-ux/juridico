import { describe, expect, it } from 'vitest'
import { bancoFalso } from '@/lib/kanban/testing/banco'
import { FERRAMENTAS } from './ferramentas'
import { FERRAMENTAS_ESCRITA } from './ferramentas-escrita'

const CLIENTE = '33333333-3333-4333-8333-333333333333'
const C1 = '77777777-7777-4777-8777-777777777777'
const C2 = '88888888-8888-4888-8888-888888888888'
const DEBORA = 'dd154172-ebb2-498a-af49-c56ada33792a'
const todas = [...FERRAMENTAS, ...FERRAMENTAS_ESCRITA]
const f = (nome: string) => todas.find(t => t.name === nome)!
const criar = f('criar_consultoria')
const lancar = f('lancar_horas_consultoria')
const registrar = f('adicionar_registro_consultoria')
const buscar = f('buscar_consultorias')
const ver = f('ver_consultoria')

const ctx = (db: unknown, role = 'advogado') => ({ db, userId: DEBORA, nome: 'Débora Brito', role, podeEscrever: true }) as never

function banco(extra: Record<string, Record<string, unknown>[]> = {}) {
  const b = bancoFalso({
    clientes: [{ id: CLIENTE, nome: 'JEPEÇAS LTDA.' }],
    profiles: [{ id: DEBORA, nome: 'Débora Brito' }],
    consultorias: [], consultoria_registros: [], consultoria_anexos: [], agenda_time_entries: [], agenda_items: [],
    ...extra,
  })
  return b
}

const base = { titulo: 'Acordos coletivos de jornada 5×2', cliente_id: CLIENTE, area: 'Trabalhista', data: '2026-12-08', minutos: 90 }

describe('conector: as ferramentas de consultoria existem', () => {
  it('leitura e escrita registradas', () => {
    for (const n of ['buscar_consultorias', 'ver_consultoria']) expect(FERRAMENTAS.some(t => t.name === n)).toBe(true)
    for (const n of ['criar_consultoria', 'lancar_horas_consultoria', 'adicionar_registro_consultoria']) expect(FERRAMENTAS_ESCRITA.some(t => t.name === n)).toBe(true)
  })
})

describe('criar_consultoria', () => {
  it('sem confirmar só mostra o resumo e não grava nada', async () => {
    const b = banco()
    const r = await criar.executar(base, ctx(b.db)) as { confirmacao_necessaria: boolean; resumo: Record<string, unknown> }
    expect(r.confirmacao_necessaria).toBe(true)
    expect(r.resumo).toMatchObject({ cliente: 'JEPEÇAS LTDA.', minutos: 90 })
    expect(b.tabelas.consultorias).toHaveLength(0)
    expect(b.tabelas.agenda_time_entries).toHaveLength(0)
  })

  it('grava a consultoria e as horas juntas, sem item na Agenda', async () => {
    const b = banco()
    const r = await criar.executar({ ...base, confirmar: true }, ctx(b.db)) as { gravado: boolean; id: string }
    expect(r.gravado).toBe(true)
    expect(b.tabelas.consultorias).toHaveLength(1)
    expect(b.tabelas.consultorias[0]).toMatchObject({ titulo: base.titulo, cliente_id: CLIENTE, area: 'Trabalhista', status: 'em_andamento', data_pedido: '2026-12-08', criado_por: DEBORA })
    expect(b.tabelas.agenda_items).toHaveLength(0)
    expect(b.tabelas.agenda_time_entries).toHaveLength(1)
    expect(b.tabelas.agenda_time_entries[0]).toMatchObject({
      consultoria_id: r.id, agenda_item_id: null, cliente_id: CLIENTE, duracao_manual_minutos: 90, usa_duracao_manual: true, cobravel: true, criado_por: DEBORA,
    })
  })

  it('a descrição leva a marca do conector uma vez só', async () => {
    const b = banco()
    await criar.executar({ ...base, descricao: 'Análise do esboço.\n\n[registrado via Claude por Fulana]', confirmar: true }, ctx(b.db))
    const d = String(b.tabelas.consultorias[0].descricao)
    expect(d.match(/\[registrado via Claude/g)).toHaveLength(1)
    expect(d).toContain('Análise do esboço.')
  })

  it('guarda a pergunta do cliente e a resposta como registros, assinados "via Claude"', async () => {
    const b = banco()
    await criar.executar({ ...base, pergunta: 'Podemos devolver a sala?', resposta: 'Sim, com ressalvas.', confirmar: true }, ctx(b.db))
    const regs = b.tabelas.consultoria_registros
    expect(regs.map(r => r.tipo).sort()).toEqual(['email_recebido', 'resposta_enviada'])
    expect(regs.find(r => r.tipo === 'email_recebido')).toMatchObject({ texto: 'Podemos devolver a sala?', autor_id: DEBORA, autor_nome: 'Débora Brito (via Claude)', data_ref: '2026-12-08' })
  })

  it('status concluida marca a data de conclusão', async () => {
    const b = banco()
    await criar.executar({ ...base, status: 'concluida', confirmar: true }, ctx(b.db))
    expect(b.tabelas.consultorias[0].status).toBe('concluida')
    expect(b.tabelas.consultorias[0].concluida_em).toBeTruthy()
  })

  it('sem tempo gasto não grava nada', async () => {
    const b = banco()
    const semTempo: Record<string, unknown> = { ...base }
    delete semTempo.minutos
    await expect(criar.executar({ ...semTempo, confirmar: true }, ctx(b.db))).rejects.toThrow(/tempo|horas|minutos/i)
    expect(b.tabelas.consultorias).toHaveLength(0)
  })

  it('cliente que não existe é recusado', async () => {
    const b = banco()
    await expect(criar.executar({ ...base, cliente_id: '44444444-4444-4444-8444-444444444444', confirmar: true }, ctx(b.db))).rejects.toThrow(/Cliente não encontrado/)
    expect(b.tabelas.consultorias).toHaveLength(0)
  })

  it('papel que não lança horas no escritório (comercial) não cria', async () => {
    const b = banco()
    await expect(criar.executar({ ...base, confirmar: true }, ctx(b.db, 'comercial'))).rejects.toThrow(/papel|horas/i)
    expect(b.tabelas.consultorias).toHaveLength(0)
  })

  it('consultoria igual do mesmo cliente avisa e só grava com permitir_duplicado', async () => {
    const b = banco({ consultorias: [{ id: '99999999-9999-4999-8999-999999999999', titulo: base.titulo.toUpperCase(), cliente_id: CLIENTE, status: 'concluida', data_pedido: '2026-12-08', atualizado_em: '2026-12-08T10:00:00Z', criado_em: '2026-12-08T10:00:00Z' }] })
    const r = await criar.executar({ ...base, confirmar: true }, ctx(b.db)) as { confirmacao_necessaria?: boolean; aviso?: string; resumo: Record<string, unknown> }
    expect(r.confirmacao_necessaria).toBe(true)
    expect(r.resumo.possivel_duplicidade).toBeTruthy()
    expect(b.tabelas.consultorias).toHaveLength(1)
    await criar.executar({ ...base, confirmar: true, permitir_duplicado: true }, ctx(b.db))
    expect(b.tabelas.consultorias).toHaveLength(2)
  })

  it('se as horas falharem, a consultoria também não fica salva', async () => {
    const b = banco()
    const db = {
      from: (t: string) => t === 'agenda_time_entries'
        ? { insert: () => ({ select: () => ({ single: async () => ({ data: null, error: { message: 'boom' } }) }) }), delete: () => ({ eq: async () => ({ error: null }) }), select: () => ({ in: () => ({ order: () => ({ range: async () => ({ data: [], error: null }) }) }) }) }
        : b.db.from(t),
    }
    await expect(criar.executar({ ...base, confirmar: true }, ctx(db))).rejects.toThrow(/horas/i)
    expect(b.tabelas.consultorias).toHaveLength(0)
  })
})

describe('lancar_horas_consultoria', () => {
  const existente = { id: C1, titulo: 'Política de benefícios', cliente_id: CLIENTE, status: 'em_andamento', data_pedido: '2026-12-08', atualizado_em: '2026-12-08T10:00:00Z', criado_em: '2026-12-08T10:00:00Z' }

  it('prévia sem confirmar; com confirmar grava na consultoria, sem item na Agenda', async () => {
    const b = banco({ consultorias: [existente] })
    const prev = await lancar.executar({ consultoria_id: C1, data: '2026-12-09', minutos: 45 }, ctx(b.db)) as { confirmacao_necessaria: boolean }
    expect(prev.confirmacao_necessaria).toBe(true)
    expect(b.tabelas.agenda_time_entries).toHaveLength(0)
    await lancar.executar({ consultoria_id: C1, data: '2026-12-09', minutos: 45, descricao: 'Revisão da minuta', confirmar: true }, ctx(b.db))
    expect(b.tabelas.agenda_time_entries[0]).toMatchObject({ consultoria_id: C1, agenda_item_id: null, cliente_id: CLIENTE, duracao_manual_minutos: 45, descricao_atividade: 'Revisão da minuta', criado_por: DEBORA })
    expect(b.tabelas.agenda_items).toHaveLength(0)
  })

  it('lançamento parecido no mesmo dia avisa antes de gravar', async () => {
    const b = banco({ consultorias: [existente] })
    await lancar.executar({ consultoria_id: C1, data: '2026-12-09', minutos: 45, confirmar: true }, ctx(b.db))
    const r = await lancar.executar({ consultoria_id: C1, data: '2026-12-09', minutos: 45, confirmar: true }, ctx(b.db)) as { confirmacao_necessaria?: boolean }
    expect(r.confirmacao_necessaria).toBe(true)
    expect(b.tabelas.agenda_time_entries).toHaveLength(1)
    await lancar.executar({ consultoria_id: C1, data: '2026-12-09', minutos: 45, confirmar: true, permitir_duplicado: true }, ctx(b.db))
    expect(b.tabelas.agenda_time_entries).toHaveLength(2)
  })

  it('consultoria inexistente, id inválido e papel sem permissão são recusados', async () => {
    const b = banco({ consultorias: [existente] })
    await expect(lancar.executar({ consultoria_id: '55555555-5555-4555-8555-555555555555', minutos: 10, confirmar: true }, ctx(b.db))).rejects.toThrow(/não encontrada/i)
    await expect(lancar.executar({ consultoria_id: 'xx', minutos: 10, confirmar: true }, ctx(b.db))).rejects.toThrow(/inválido/i)
    await expect(lancar.executar({ consultoria_id: C1, minutos: 10, confirmar: true }, ctx(b.db, 'comercial'))).rejects.toThrow(/papel|horas/i)
    expect(b.tabelas.agenda_time_entries).toHaveLength(0)
  })
})

describe('adicionar_registro_consultoria', () => {
  const existente = { id: C1, titulo: 'GWS x Barma', cliente_id: CLIENTE, status: 'em_andamento', data_pedido: '2026-12-08', atualizado_em: '2026-12-08T10:00:00Z', criado_em: '2026-12-08T10:00:00Z' }

  it('prévia sem confirmar; com confirmar grava e assina "via Claude"', async () => {
    const b = banco({ consultorias: [existente] })
    await registrar.executar({ consultoria_id: C1, tipo: 'email_recebido', assunto: 'Dúvida do Ricardo', texto: 'Podemos devolver a sala 1402?' }, ctx(b.db))
    expect(b.tabelas.consultoria_registros).toHaveLength(0)
    await registrar.executar({ consultoria_id: C1, tipo: 'email_recebido', assunto: 'Dúvida do Ricardo', texto: 'Podemos devolver a sala 1402?', data: '2026-12-08', confirmar: true }, ctx(b.db))
    expect(b.tabelas.consultoria_registros[0]).toMatchObject({ consultoria_id: C1, tipo: 'email_recebido', assunto: 'Dúvida do Ricardo', autor_nome: 'Débora Brito (via Claude)' })
  })

  it('tipo inválido e texto vazio são recusados', async () => {
    const b = banco({ consultorias: [existente] })
    await expect(registrar.executar({ consultoria_id: C1, tipo: 'foto', texto: 'x', confirmar: true }, ctx(b.db))).rejects.toThrow(/tipo/i)
    await expect(registrar.executar({ consultoria_id: C1, tipo: 'nota', texto: '  ', confirmar: true }, ctx(b.db))).rejects.toThrow(/texto/i)
    expect(b.tabelas.consultoria_registros).toHaveLength(0)
  })
})

describe('buscar_consultorias e ver_consultoria', () => {
  const dados = () => banco({
    consultorias: [
      { id: C1, titulo: 'Política de benefícios 2027', cliente_id: CLIENTE, area: 'Trabalhista', status: 'concluida', data_pedido: '2026-12-08', atualizado_em: '2026-12-08T10:00:00Z', criado_em: '2026-12-08T10:00:00Z' },
      { id: C2, titulo: 'Devolução da sala 1402', cliente_id: 'outro', status: 'arquivada', data_pedido: '2026-12-01', atualizado_em: '2026-12-01T10:00:00Z', criado_em: '2026-12-01T10:00:00Z' },
    ],
    consultoria_registros: [{ id: 'r1', consultoria_id: C1, tipo: 'nota', assunto: 'x', texto: 'Texto do registro', data_ref: '2026-12-08', autor_id: DEBORA, autor_nome: 'Débora', criado_em: '2026-12-08T10:00:00Z' }],
    agenda_time_entries: [{ id: 'h1', consultoria_id: C1, cliente_id: CLIENTE, inicio_em: '2026-12-08T15:00:00Z', usa_duracao_manual: true, duracao_manual_minutos: 30, cobravel: true, status_cobranca: 'pendente', descricao_atividade: 'Análise', criado_por: DEBORA, valor_hora: 500, valor_total: 250 }],
  })

  it('busca por texto, por cliente e esconde arquivadas', async () => {
    const b = dados()
    const porTexto = await buscar.executar({ texto: 'politica' }, ctx(b.db)) as Array<{ id: string; minutos: number }>
    expect(porTexto.map(c => c.id)).toEqual([C1])
    expect(porTexto[0].minutos).toBe(30)
    expect(await buscar.executar({ texto: 'sala' }, ctx(b.db))).toEqual([])
    expect((await buscar.executar({ texto: 'sala', incluir_arquivadas: true }, ctx(b.db)) as unknown[])).toHaveLength(1)
    expect((await buscar.executar({ cliente_id: CLIENTE }, ctx(b.db)) as unknown[])).toHaveLength(1)
  })

  it('ver_consultoria devolve registros e horas, nunca o valor em dinheiro', async () => {
    const b = dados()
    const r = await ver.executar({ id: C1 }, ctx(b.db)) as Record<string, unknown>
    expect(JSON.stringify(r)).toContain('Texto do registro')
    expect(r.total_minutos).toBe(30)
    expect(JSON.stringify(r)).not.toMatch(/valor_hora|valor_total|500|250/)
    await expect(ver.executar({ id: '66666666-6666-4666-8666-666666666666' }, ctx(b.db))).rejects.toThrow(/não encontrada/i)
  })
})

describe('criar_compromisso não cria mais consultoria na Agenda', () => {
  it('recusa tipo consultoria e manda usar criar_consultoria', async () => {
    const b = banco()
    const cc = f('criar_compromisso')
    await expect(cc.executar({ titulo: 'x', tipo: 'consultoria', data_inicio: '2026-12-08', cliente_id: CLIENTE, minutos: 30, confirmar: true }, ctx(b.db))).rejects.toThrow(/criar_consultoria/)
    expect(b.tabelas.agenda_items).toHaveLength(0)
    expect(b.tabelas.agenda_time_entries).toHaveLength(0)
  })
})
