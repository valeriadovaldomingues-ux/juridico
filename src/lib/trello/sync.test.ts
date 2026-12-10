import { beforeEach, describe, expect, it, vi } from 'vitest'

const { mockFetchOpenCards, mockFetchLists, mockCreateClient } = vi.hoisted(() => ({
  mockFetchOpenCards: vi.fn(),
  mockFetchLists: vi.fn(),
  mockCreateClient: vi.fn(),
}))

vi.mock('./api', () => ({
  fetchOpenCards: mockFetchOpenCards,
  fetchLists: mockFetchLists,
}))

vi.mock('@/lib/supabase/server', () => ({
  createClient: mockCreateClient,
}))

import { syncTrelloBoard, idsParaArquivar, liberarSincronizacoesTravadas, camposDoTrello } from './sync'

function cartao(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    id: 'card-1',
    name: 'Tarefa teste',
    desc: '',
    idList: 'list-tuane',
    idMembers: [] as string[],
    due: null,
    labels: [],
    closed: false,
    ...overrides,
  }
}

/** Fake mínimo do client Supabase — cobre só as tabelas tocadas pelo sync. */
function supabaseFake(opts: {
  listMappings?: Array<Record<string, unknown>>
  memberMappings?: Array<Record<string, unknown>>
}) {
  const inserts: Array<{ table: string; payload: unknown }> = []
  const updates: Array<{ table: string; payload: unknown }> = []

  return {
    inserts,
    updates,
    from: vi.fn((table: string) => {
      if (table === 'trello_sync_logs') {
        return {
          insert: vi.fn().mockReturnThis(),
          select: vi.fn().mockReturnThis(),
          single: vi.fn().mockResolvedValue({ data: { id: 'log-1' }, error: null }),
          update: vi.fn((payload: unknown) => { updates.push({ table, payload }); return { eq: vi.fn().mockResolvedValue({ error: null }) } }),
        }
      }
      if (table === 'trello_integrations') {
        return {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          single: vi.fn().mockResolvedValue({
            data: { id: 'integ-1', board_id: 'board-1', api_key: 'k', api_token: 't' },
            error: null,
          }),
        }
      }
      if (table === 'trello_list_mappings') {
        return {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockResolvedValue({ data: opts.listMappings ?? [], error: null }),
          update: vi.fn((payload: unknown) => {
            updates.push({ table, payload })
            const cadeia = { eq: vi.fn(() => cadeia), then: (r: (v: unknown) => void) => r({ error: null }) }
            return cadeia
          }),
        }
      }
      if (table === 'trello_member_mappings') {
        return {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockResolvedValue({ data: opts.memberMappings ?? [], error: null }),
        }
      }
      if (table === 'kanban_tasks') {
        return {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          order: vi.fn().mockReturnThis(),
          limit: vi.fn().mockReturnThis(),
          maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
          insert: vi.fn((payload: unknown) => { inserts.push({ table, payload }); return Promise.resolve({ error: null }) }),
          update: vi.fn((payload: unknown) => { updates.push({ table, payload }); return { eq: vi.fn().mockResolvedValue({ error: null }) } }),
        }
      }
      throw new Error(`tabela inesperada no teste: ${table}`)
    }),
  }
}

beforeEach(() => {
  mockFetchLists.mockReset()
  mockFetchLists.mockResolvedValue([])
  mockFetchOpenCards.mockReset()
  mockCreateClient.mockReset()
})

describe('syncTrelloBoard — responsável: lista tem prioridade sobre membro', () => {
  it('usa o profile_id da lista quando ela representa uma pessoa, mesmo sem membro atribuído no card', async () => {
    mockFetchOpenCards.mockResolvedValue([cartao({ idList: 'list-tuane', idMembers: [] })])
    const supabase = supabaseFake({
      listMappings: [{ trello_list_id: 'list-tuane', kanban_status: 'a_fazer', profile_id: 'profile-tuane' }],
      memberMappings: [],
    })
    mockCreateClient.mockResolvedValue(supabase)

    const resultado = await syncTrelloBoard('integ-1', 'user-1')

    expect(resultado.cards_criados).toBe(1)
    expect(resultado.sem_responsavel).toBe(0)
    expect(supabase.inserts[0].payload).toMatchObject({ responsavel_id: 'profile-tuane', status: 'a_fazer' })
  })

  it('lista com pessoa vinculada ignora o membro atribuído no card (lista vence)', async () => {
    mockFetchOpenCards.mockResolvedValue([cartao({ idList: 'list-tuane', idMembers: ['member-outro'] })])
    const supabase = supabaseFake({
      listMappings: [{ trello_list_id: 'list-tuane', kanban_status: 'a_fazer', profile_id: 'profile-tuane' }],
      memberMappings: [{ trello_member_id: 'member-outro', profile_id: 'profile-outro' }],
    })
    mockCreateClient.mockResolvedValue(supabase)

    const resultado = await syncTrelloBoard('integ-1', 'user-1')

    expect(supabase.inserts[0].payload).toMatchObject({ responsavel_id: 'profile-tuane' })
    expect(resultado.sem_responsavel).toBe(0)
  })

  it('cai para o membro atribuído quando a lista não representa uma pessoa (profile_id nulo)', async () => {
    mockFetchOpenCards.mockResolvedValue([cartao({ idList: 'list-prazos', idMembers: ['member-x'] })])
    const supabase = supabaseFake({
      listMappings: [{ trello_list_id: 'list-prazos', kanban_status: 'a_fazer', profile_id: null }],
      memberMappings: [{ trello_member_id: 'member-x', profile_id: 'profile-x' }],
    })
    mockCreateClient.mockResolvedValue(supabase)

    const resultado = await syncTrelloBoard('integ-1', 'user-1')

    expect(supabase.inserts[0].payload).toMatchObject({ responsavel_id: 'profile-x' })
    expect(resultado.sem_responsavel).toBe(0)
  })

  it('sem lista-pessoa e sem membro mapeado, fica sem responsável e é contabilizado', async () => {
    mockFetchOpenCards.mockResolvedValue([cartao({ idList: 'list-prazos', idMembers: ['member-desconhecido'] })])
    const supabase = supabaseFake({
      listMappings: [{ trello_list_id: 'list-prazos', kanban_status: 'a_fazer', profile_id: null }],
      memberMappings: [],
    })
    mockCreateClient.mockResolvedValue(supabase)

    const resultado = await syncTrelloBoard('integ-1', 'user-1')

    expect(supabase.inserts[0].payload).toMatchObject({ responsavel_id: null })
    expect(resultado.sem_responsavel).toBe(1)
    expect(resultado.membros_nao_mapeados).toHaveLength(1)
  })

  it('persiste trello_list_id e trello_list_nome no card, para colunas por lista sem responsável', async () => {
    mockFetchOpenCards.mockResolvedValue([cartao({ idList: 'list-prazos-civeis', idMembers: [] })])
    const supabase = supabaseFake({
      listMappings: [{
        trello_list_id:   'list-prazos-civeis',
        trello_list_name: 'PRAZOS CÍVEIS',
        kanban_status:    'a_fazer',
        profile_id:       null,
      }],
      memberMappings: [],
    })
    mockCreateClient.mockResolvedValue(supabase)

    await syncTrelloBoard('integ-1', 'user-1')

    expect(supabase.inserts[0].payload).toMatchObject({
      responsavel_id:   null,
      trello_list_id:   'list-prazos-civeis',
      trello_list_nome: 'PRAZOS CÍVEIS',
    })
  })

  it('card que já existe e NÃO mudou no Trello não tem status, responsável, título nem prazo sobrescritos', async () => {
    mockFetchOpenCards.mockResolvedValue([cartao({ name: 'Título novo no Trello', idList: 'list-tuane', due: '2026-12-01T00:00:00Z' })])
    const supabase = supabaseFake({
      listMappings: [{ trello_list_id: 'list-tuane', trello_list_name: 'Tuane', kanban_status: 'a_fazer', profile_id: 'profile-tuane' }],
    })
    // o card já existe (foi movido para "concluido" no PEDV)
    const original = supabase.from.getMockImplementation()!
    supabase.from.mockImplementation((table: string) => {
      const t = original(table) as Record<string, unknown>
      if (table === 'kanban_tasks') t.maybeSingle = vi.fn().mockResolvedValue({ data: { id: 'task-1', status: 'concluido', responsavel_id: 'profile-tuane', trello_list_id: 'list-tuane', trello_member_id: null, updated_at: '2026-11-17T20:00:00Z' }, error: null })
      return t as never
    })
    mockCreateClient.mockResolvedValue(supabase)

    await syncTrelloBoard('integ-1', 'user-1')

    const atualizacao = supabase.updates.find(u => u.table === 'kanban_tasks')!.payload as Record<string, unknown>
    expect(atualizacao).toMatchObject({ trello_list_id: 'list-tuane', trello_list_nome: 'Tuane' })
    for (const campo of ['status', 'responsavel_id', 'titulo', 'descricao', 'prioridade', 'data', 'updated_at']) expect(atualizacao).not.toHaveProperty(campo)
    expect(supabase.inserts).toHaveLength(0)
  })

  it('lista ignorada não conta como sem responsável nem entra no board', async () => {
    mockFetchOpenCards.mockResolvedValue([cartao({ idList: 'list-planilha' })])
    const supabase = supabaseFake({
      listMappings: [{ trello_list_id: 'list-planilha', kanban_status: 'ignorar', profile_id: null }],
      memberMappings: [],
    })
    mockCreateClient.mockResolvedValue(supabase)

    const resultado = await syncTrelloBoard('integ-1', 'user-1')

    expect(resultado.cards_ignorados).toBe(1)
    expect(resultado.cards_criados).toBe(0)
    expect(supabase.inserts).toHaveLength(0)
  })
})

describe('syncTrelloBoard — posição da lista e cards que sumiram do Trello', () => {
  it('grava a posição da lista do Trello no card (ordem das colunas igual ao Trello)', async () => {
    mockFetchOpenCards.mockResolvedValue([cartao()])
    mockFetchLists.mockResolvedValue([{ id: 'list-tuane', name: 'Tuane', closed: false, pos: 529511.2 }])
    const supabase = supabaseFake({ listMappings: [{ trello_list_id: 'list-tuane', kanban_status: 'a_fazer', trello_list_name: 'Tuane' }] })
    mockCreateClient.mockResolvedValue(supabase)

    await syncTrelloBoard('integ-1', null, supabase as never)

    const insert = supabase.inserts.find(i => i.table === 'kanban_tasks')?.payload as Record<string, unknown>
    expect(insert.trello_list_pos).toBe(529511.2)
  })

  it('segue sincronizando quando a busca das posições falha', async () => {
    mockFetchOpenCards.mockResolvedValue([cartao()])
    mockFetchLists.mockRejectedValue(new Error('Trello 500'))
    const supabase = supabaseFake({ listMappings: [{ trello_list_id: 'list-tuane', kanban_status: 'a_fazer' }] })
    mockCreateClient.mockResolvedValue(supabase)

    const r = await syncTrelloBoard('integ-1', null, supabase as never)
    expect(r.success).toBe(true)
  })

  it('idsParaArquivar devolve só os cards que não estão mais abertos no Trello', () => {
    const existentes = [
      { id: 'a', origem_id: 'trello-1' },
      { id: 'b', origem_id: 'trello-2' },
      { id: 'c', origem_id: null },
    ]
    expect(idsParaArquivar(existentes, new Set(['trello-1']))).toEqual(['b'])
    expect(idsParaArquivar(existentes, new Set(['trello-1', 'trello-2']))).toEqual([])
  })
})

describe('liberarSincronizacoesTravadas', () => {
  it('marca como erro as sincronizações "em andamento" mais antigas que o limite', async () => {
    const chamadas: Array<[string, unknown[]]> = []
    const cadeia = {
      eq: (...a: unknown[]) => { chamadas.push(['eq', a]); return cadeia },
      lt: (...a: unknown[]) => { chamadas.push(['lt', a]); return Promise.resolve({ error: null }) },
    }
    let payload: Record<string, unknown> = {}
    const fake = { from: () => ({ update: (p: Record<string, unknown>) => { payload = p; return cadeia } }) }
    await liberarSincronizacoesTravadas(fake, 'integ-1', 10)
    expect(payload.status).toBe('erro')
    expect(chamadas).toContainEqual(['eq', ['status', 'em_andamento']])
    const lt = chamadas.find(c => c[0] === 'lt')!
    expect(lt[1][0]).toBe('started_at')
    expect(Date.now() - new Date(lt[1][1] as string).getTime()).toBeGreaterThanOrEqual(10 * 60_000 - 1000)
  })
})


describe('camposDoTrello: regra por campo entre PEDV e Trello', () => {
  const card = { name: 'Título no Trello', desc: 'desc', idList: 'list-marcelo', due: '2026-11-19T18:00:00Z', dateLastActivity: '2026-11-17T18:00:00Z' }
  const base = { card, kanbanStatus: 'a_fazer', responsavelId: 'marcelo', firstMemberId: 'm-marcelo', prioridade: 'media', data: '2026-11-19', listaNome: 'Marcelo' }
  const existente = { status: 'fazendo', responsavel_id: 'tuane', trello_list_id: 'list-marcelo', trello_member_id: 'm-marcelo', updated_at: '2026-11-17T19:00:00Z' }
  const agora = '2026-11-17T21:00:00Z'

  it('card movido só no PEDV (lista igual) e Trello sem novidade: só atualiza o que é do Trello', () => {
    const c = camposDoTrello({ ...base, existente }, false, agora, 3)
    expect(c).toEqual({ trello_member_id: 'm-marcelo', trello_list_id: 'list-marcelo', trello_list_nome: 'Marcelo', trello_list_pos: 3 })
  })
  it('card que mudou de lista no Trello (ex.: PLANILHA DIÁRIA → Marcelo): traz status e responsável', () => {
    const c = camposDoTrello({ ...base, existente: { ...existente, trello_list_id: 'list-planilha' } }, false, agora, 3)
    expect(c).toMatchObject({ status: 'a_fazer', responsavel_id: 'marcelo', updated_at: agora })
    expect(c).not.toHaveProperty('titulo')
  })
  it('mudou o membro no Trello: traz o responsável', () => {
    const c = camposDoTrello({ ...base, existente: { ...existente, trello_member_id: 'm-outro' } }, false, agora, null)
    expect(c).toMatchObject({ responsavel_id: 'marcelo' })
  })
  it('atividade no Trello mais nova que a última gravação no PEDV: traz prazo, título, descrição e prioridade', () => {
    const c = camposDoTrello({ ...base, existente: { ...existente, updated_at: '2026-11-17T10:00:00Z' } }, false, agora, null)
    expect(c).toMatchObject({ titulo: 'Título no Trello', data: '2026-11-19', prioridade: 'media', descricao: 'desc' })
    expect(c).not.toHaveProperty('status')
  })
  it('atividade no Trello mais ANTIGA que a edição feita no PEDV: não sobrescreve', () => {
    const c = camposDoTrello({ ...base, existente: { ...existente, updated_at: '2026-11-17T20:00:00Z' } }, false, agora, null)
    expect(c).not.toHaveProperty('titulo')
    expect(c).not.toHaveProperty('data')
  })
  it('atualização manual (forçar): o Trello vence em tudo', () => {
    const c = camposDoTrello({ ...base, existente }, true, agora, null)
    expect(c).toMatchObject({ status: 'a_fazer', responsavel_id: 'marcelo', titulo: 'Título no Trello', data: '2026-11-19' })
  })
  it('atualização manual não reabre o que foi concluído no PEDV (só se o cartão mudou no Trello)', () => {
    const concluido = { ...existente, status: 'concluido' }
    const c = camposDoTrello({ ...base, existente: concluido }, true, agora, null)
    expect(c).not.toHaveProperty('status')
    expect(c).not.toHaveProperty('responsavel_id')
  })
  it('concluído no PEDV e movido de lista no Trello: continua concluído (o responsável acompanha a nova lista)', () => {
    const concluido = { ...existente, status: 'concluido', trello_list_id: 'outra' }
    for (const forcar of [false, true]) {
      const c = camposDoTrello({ ...base, existente: concluido }, forcar, agora, null)
      expect(c).not.toHaveProperty('status')
      expect(c).toMatchObject({ responsavel_id: 'marcelo', trello_list_id: 'list-marcelo', updated_at: agora })
    }
  })
  it('concluído no PEDV e com outro membro no Trello: continua concluído', () => {
    const concluido = { ...existente, status: 'concluido', trello_member_id: 'm-outro' }
    expect(camposDoTrello({ ...base, existente: concluido }, false, agora, null)).not.toHaveProperty('status')
  })
  it('estava na lista de concluídos do Trello e saiu dela: aí sim reabre (foi a decisão de quem mexeu lá)', () => {
    const naListaDeConcluidos = { ...existente, status: 'concluido', trello_list_id: 'list-concluidos' }
    const c = camposDoTrello({ ...base, existente: naListaDeConcluidos, listaAnteriorConcluida: true }, false, agora, null)
    expect(c).toMatchObject({ status: 'a_fazer', responsavel_id: 'marcelo' })
  })
})

describe('camposDoTrello: cartão movido de lista dentro do PEDV', () => {
  const card = { name: 'T', desc: '', idList: 'list-origem', due: null, dateLastActivity: '2026-11-17T18:00:00Z' }
  const base = { card, kanbanStatus: 'a_fazer', responsavelId: 'marcelo', firstMemberId: null, prioridade: 'media', data: null, listaNome: 'Origem' }
  // No PEDV foi para "list-destino"; a última lista vista no Trello é "list-origem".
  const movido = { status: 'a_fazer', responsavel_id: null, trello_list_id: 'list-destino', trello_member_id: null, updated_at: '2026-11-17T20:00:00Z', trello_lista_vista: 'list-origem' }
  const agora = '2026-11-17T21:00:00Z'

  it('Trello parado: a sincronização não devolve o cartão para a lista antiga', () => {
    expect(camposDoTrello({ ...base, existente: movido }, false, agora, 3)).toEqual({ trello_member_id: null })
  })

  it('o cartão mudou de lista no Trello depois: o Trello vale e a marca sai', () => {
    const c = camposDoTrello({ ...base, card: { ...card, idList: 'list-outra' }, existente: movido }, false, agora, 3)
    expect(c).toMatchObject({ trello_list_id: 'list-outra', trello_lista_vista: null, responsavel_id: 'marcelo' })
  })

  it('"Atualizar do Trello" (forçar) continua mandando em tudo', () => {
    const c = camposDoTrello({ ...base, existente: movido }, true, agora, 3)
    expect(c).toMatchObject({ trello_list_id: 'list-origem', trello_lista_vista: null, responsavel_id: 'marcelo' })
  })
})
