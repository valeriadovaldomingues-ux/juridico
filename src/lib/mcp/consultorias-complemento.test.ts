import { afterEach, describe, expect, it, vi } from 'vitest'
import { bancoFalso } from '@/lib/kanban/testing/banco'
import { FERRAMENTAS_ESCRITA } from './ferramentas-escrita'

// Complemento do conector para a área Consultorias (pedido da Débora, 14/12/2026): atualizar a consultoria,
// vincular horas que já estavam lançadas e anexar arquivos. Toda gravação é em duas etapas.

const CLIENTE = '33333333-3333-4333-8333-333333333333'
const OUTRO_CLIENTE = '44444444-4444-4444-8444-444444444444'
const C1 = '77777777-7777-4777-8777-777777777777'
const C2 = '88888888-8888-4888-8888-888888888888'
const H1 = '11111111-aaaa-4aaa-8aaa-111111111111'
const H2 = '22222222-aaaa-4aaa-8aaa-222222222222'
const H3 = '33333333-aaaa-4aaa-8aaa-333333333333'
const ITEM = '99999999-9999-4999-8999-999999999999'
const DEBORA = 'dd154172-ebb2-498a-af49-c56ada33792a'
const OUTRA = 'ee000000-0000-4000-8000-000000000001'
const f = (n: string) => FERRAMENTAS_ESCRITA.find(t => t.name === n)!
const atualizar = f('atualizar_consultoria')
const vincular = f('vincular_horas_a_consultoria')
const preparar = f('preparar_anexo_consultoria')
const confirmarAnexo = f('confirmar_anexo_consultoria')

const consultoria = { id: C1, titulo: 'GWS x Barma', cliente_id: CLIENTE, area: 'Cível', descricao: 'Pedido original', status: 'em_andamento', responsavel_id: null, data_pedido: '2026-12-08', atualizado_em: '2026-12-08T10:00:00Z', criado_em: '2026-12-08T10:00:00Z' }
const hora = (id: string, extra: Record<string, unknown> = {}) => ({
  id, consultoria_id: null, agenda_item_id: ITEM, cliente_id: CLIENTE, inicio_em: '2026-12-08T15:00:00Z', usa_duracao_manual: true, duracao_manual_minutos: 30,
  cobravel: true, status_cobranca: 'pendente', descricao_atividade: 'Análise do e-mail', criado_por: DEBORA, valor_hora: null, ...extra,
})

function banco(extra: Record<string, Record<string, unknown>[]> = {}) {
  return bancoFalso({
    clientes: [{ id: CLIENTE, nome: 'GWS LTDA.' }, { id: OUTRO_CLIENTE, nome: 'OUTRA S.A.' }],
    profiles: [{ id: DEBORA, nome: 'Débora Brito' }, { id: OUTRA, nome: 'Outra Pessoa' }],
    consultorias: [{ ...consultoria }], consultoria_registros: [], consultoria_anexos: [], agenda_time_entries: [], agenda_items: [],
    ...extra,
  })
}
const ctx = (b: ReturnType<typeof banco>, role = 'advogado', userId = DEBORA) =>
  ({ db: { ...b.db, storage: { from: () => b.storage } }, userId, nome: 'Débora Brito', role, podeEscrever: true }) as never

afterEach(() => vi.unstubAllEnvs())

describe('as novas ferramentas existem', () => {
  it('estão entre as de gravação', () => {
    for (const t of [atualizar, vincular, preparar, confirmarAnexo]) expect(t).toBeTruthy()
  })
})

describe('atualizar_consultoria', () => {
  it('sem confirmar mostra antes e depois e não grava', async () => {
    const b = banco()
    const r = await atualizar.executar({ consultoria_id: C1, titulo: 'GWS x Barma — acordo', status: 'concluida' }, ctx(b)) as { confirmacao_necessaria: boolean; resumo: { mudancas: Record<string, { de: unknown; para: unknown }> } }
    expect(r.confirmacao_necessaria).toBe(true)
    expect(r.resumo.mudancas.titulo).toEqual({ de: 'GWS x Barma', para: 'GWS x Barma — acordo' })
    expect(r.resumo.mudancas.status.para).toMatch(/conclu/i)
    expect(b.tabelas.consultorias[0]).toMatchObject({ titulo: 'GWS x Barma', status: 'em_andamento' })
  })

  it('com confirmar grava título, situação, área e responsável', async () => {
    const b = banco()
    await atualizar.executar({ consultoria_id: C1, titulo: 'Novo título', status: 'aguardando_cliente', area: 'Trabalhista', responsavel_id: OUTRA, confirmar: true }, ctx(b))
    expect(b.tabelas.consultorias[0]).toMatchObject({ titulo: 'Novo título', status: 'aguardando_cliente', area: 'Trabalhista', responsavel_id: OUTRA })
  })

  it('arquivar e concluir passam pelo mesmo caminho da tela', async () => {
    const b = banco()
    await atualizar.executar({ consultoria_id: C1, status: 'concluida', confirmar: true }, ctx(b))
    expect(b.tabelas.consultorias[0].status).toBe('concluida')
    expect(b.tabelas.consultorias[0].concluida_em).toBeTruthy()
    await atualizar.executar({ consultoria_id: C1, status: 'arquivada', confirmar: true }, ctx(b))
    expect(b.tabelas.consultorias[0]).toMatchObject({ status: 'arquivada', concluida_em: null })
  })

  it('trocar o cliente leva as horas junto e mostra o aviso na prévia', async () => {
    const b = banco({ agenda_time_entries: [hora(H1, { consultoria_id: C1, agenda_item_id: null })] })
    const prev = await atualizar.executar({ consultoria_id: C1, cliente_id: OUTRO_CLIENTE }, ctx(b)) as { resumo: { aviso_horas?: string } }
    expect(prev.resumo.aviso_horas).toMatch(/horas/i)
    await atualizar.executar({ consultoria_id: C1, cliente_id: OUTRO_CLIENTE, confirmar: true }, ctx(b))
    expect(b.tabelas.consultorias[0].cliente_id).toBe(OUTRO_CLIENTE)
    expect(b.tabelas.agenda_time_entries[0].cliente_id).toBe(OUTRO_CLIENTE)
  })

  it('não troca o cliente se houver horas já faturadas', async () => {
    const b = banco({ agenda_time_entries: [hora(H1, { consultoria_id: C1, agenda_item_id: null, status_cobranca: 'faturado' })] })
    await expect(atualizar.executar({ consultoria_id: C1, cliente_id: OUTRO_CLIENTE, confirmar: true }, ctx(b))).rejects.toThrow(/faturad/i)
    expect(b.tabelas.consultorias[0].cliente_id).toBe(CLIENTE)
  })

  it('recusa: nada a mudar, id inválido, situação inválida, inexistente e papel sem permissão', async () => {
    const b = banco()
    await expect(atualizar.executar({ consultoria_id: C1, confirmar: true }, ctx(b))).rejects.toThrow(/o que mudar|nada/i)
    await expect(atualizar.executar({ consultoria_id: 'xx', titulo: 'a', confirmar: true }, ctx(b))).rejects.toThrow(/inválido/i)
    await expect(atualizar.executar({ consultoria_id: C1, status: 'feito', confirmar: true }, ctx(b))).rejects.toThrow(/situa/i)
    await expect(atualizar.executar({ consultoria_id: C2, titulo: 'a', confirmar: true }, ctx(b))).rejects.toThrow(/não encontrada/i)
    await expect(atualizar.executar({ consultoria_id: C1, titulo: 'a', confirmar: true }, ctx(b, 'comercial'))).rejects.toThrow(/papel|horas/i)
    expect(b.tabelas.consultorias[0].titulo).toBe('GWS x Barma')
  })
})

describe('vincular_horas_a_consultoria', () => {
  it('sem confirmar mostra as horas e não grava; com confirmar liga à consultoria sem tirar do item da Agenda', async () => {
    const b = banco({ agenda_time_entries: [hora(H1), hora(H2, { duracao_manual_minutos: 45 })] })
    const prev = await vincular.executar({ consultoria_id: C1, hora_ids: [H1, H2] }, ctx(b)) as { confirmacao_necessaria: boolean; resumo: { total_minutos: number } }
    expect(prev.confirmacao_necessaria).toBe(true)
    expect(prev.resumo.total_minutos).toBe(75)
    expect(b.tabelas.agenda_time_entries.every(h => h.consultoria_id === null)).toBe(true)
    await vincular.executar({ consultoria_id: C1, hora_ids: [H1, H2], confirmar: true }, ctx(b))
    expect(b.tabelas.agenda_time_entries.map(h => h.consultoria_id)).toEqual([C1, C1])
    expect(b.tabelas.agenda_time_entries.map(h => h.agenda_item_id)).toEqual([ITEM, ITEM])
  })

  it('recusa hora de outro cliente, já faturada, inexistente ou já ligada a outra consultoria, e não grava nenhuma', async () => {
    const b = banco({ agenda_time_entries: [
      hora(H1), hora(H2, { cliente_id: OUTRO_CLIENTE }), hora(H3, { status_cobranca: 'faturado' }),
    ] })
    await expect(vincular.executar({ consultoria_id: C1, hora_ids: [H1, H2], confirmar: true }, ctx(b))).rejects.toThrow(/outro cliente/i)
    await expect(vincular.executar({ consultoria_id: C1, hora_ids: [H1, H3], confirmar: true }, ctx(b))).rejects.toThrow(/faturad/i)
    await expect(vincular.executar({ consultoria_id: C1, hora_ids: [H1, '55555555-5555-4555-8555-555555555555'], confirmar: true }, ctx(b))).rejects.toThrow(/não encontrada/i)
    b.tabelas.agenda_time_entries[0].consultoria_id = C2
    await expect(vincular.executar({ consultoria_id: C1, hora_ids: [H1], confirmar: true }, ctx(b))).rejects.toThrow(/outra consultoria/i)
    expect(b.tabelas.agenda_time_entries.filter(h => h.consultoria_id === C1)).toHaveLength(0)
  })

  it('hora de outra pessoa só o gerente ou sócio mexe', async () => {
    const b = banco({ agenda_time_entries: [hora(H1, { criado_por: OUTRA })] })
    await expect(vincular.executar({ consultoria_id: C1, hora_ids: [H1], confirmar: true }, ctx(b))).rejects.toThrow(/quem lançou|gerente|sócio/i)
    await vincular.executar({ consultoria_id: C1, hora_ids: [H1], confirmar: true }, ctx(b, 'gerente'))
    expect(b.tabelas.agenda_time_entries[0].consultoria_id).toBe(C1)
  })

  it('lista vazia, id inválido e mais de 50 horas são recusados', async () => {
    const b = banco()
    await expect(vincular.executar({ consultoria_id: C1, hora_ids: [], confirmar: true }, ctx(b))).rejects.toThrow(/hora/i)
    await expect(vincular.executar({ consultoria_id: C1, hora_ids: ['xx'], confirmar: true }, ctx(b))).rejects.toThrow(/inválido/i)
    await expect(vincular.executar({ consultoria_id: C1, hora_ids: Array.from({ length: 51 }, () => H1), confirmar: true }, ctx(b))).rejects.toThrow(/50/)
  })

  it('o mesmo id repetido conta uma vez só', async () => {
    const b = banco({ agenda_time_entries: [hora(H1)] })
    const r = await vincular.executar({ consultoria_id: C1, hora_ids: [H1, H1] }, ctx(b)) as { resumo: { total_minutos: number } }
    expect(r.resumo.total_minutos).toBe(30)
  })
})

describe('anexar arquivo: preparar_anexo_consultoria e confirmar_anexo_consultoria', () => {
  it('sem confirmar não cria nada', async () => {
    const b = banco()
    const r = await preparar.executar({ consultoria_id: C1, nome: 'email.pdf', tamanho: 1000 }, ctx(b)) as { confirmacao_necessaria: boolean }
    expect(r.confirmacao_necessaria).toBe(true)
    expect(b.tabelas.consultoria_anexos).toHaveLength(0)
  })

  it('com confirmar cria o anexo pendente e devolve o endereço de envio', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://exemplo.supabase.co')
    const b = banco()
    const r = await preparar.executar({ consultoria_id: C1, nome: 'e-mail do cliente.pdf', tamanho: 2048, tipo: 'application/pdf', categoria: 'email_recebido', confirmar: true }, ctx(b)) as {
      anexo_id: string; envio: { metodo: string; url: string; cabecalhos: Record<string, string>; comando_curl: string }; proximo_passo: string
    }
    expect(b.tabelas.consultoria_anexos[0]).toMatchObject({ consultoria_id: C1, nome: 'e-mail do cliente.pdf', categoria: 'email_recebido', pronto: false, autor_id: DEBORA })
    expect(r.anexo_id).toBe(b.tabelas.consultoria_anexos[0].id)
    expect(r.envio.metodo).toBe('PUT')
    expect(r.envio.url).toMatch(/^https:\/\/exemplo\.supabase\.co\/storage\/v1\/object\/upload\/sign\/consultorias-anexos\/.+\?token=tok/)
    expect(r.envio.url).not.toContain(' ')
    expect(r.envio.cabecalhos['Content-Type']).toBe('application/pdf')
    expect(r.envio.comando_curl).toContain('curl')
    expect(r.proximo_passo).toMatch(/confirmar_anexo_consultoria/)
  })

  it('confirmar só marca o anexo como pronto depois que o arquivo chegou', async () => {
    const b = banco()
    const p = await preparar.executar({ consultoria_id: C1, nome: 'a.pdf', tamanho: 10, confirmar: true }, ctx(b)) as { anexo_id: string }
    await expect(confirmarAnexo.executar({ consultoria_id: C1, anexo_id: p.anexo_id }, ctx(b))).rejects.toThrow(/não chegou/i)
    expect(b.tabelas.consultoria_anexos[0].pronto).toBe(false)
    b.arquivos.set(String(b.tabelas.consultoria_anexos[0].caminho), 10)
    const ok = await confirmarAnexo.executar({ consultoria_id: C1, anexo_id: p.anexo_id }, ctx(b)) as { gravado: boolean }
    expect(ok.gravado).toBe(true)
    expect(b.tabelas.consultoria_anexos[0].pronto).toBe(true)
  })

  it('recusa arquivo vazio, acima de 50 MB, consultoria inexistente, id inválido e papel sem permissão', async () => {
    const b = banco()
    await expect(preparar.executar({ consultoria_id: C1, nome: 'a.pdf', tamanho: 0, confirmar: true }, ctx(b))).rejects.toThrow(/vazio|tamanho/i)
    await expect(preparar.executar({ consultoria_id: C1, nome: 'a.pdf', tamanho: 60 * 1024 * 1024, confirmar: true }, ctx(b))).rejects.toThrow(/50 MB/)
    await expect(preparar.executar({ consultoria_id: C2, nome: 'a.pdf', tamanho: 10, confirmar: true }, ctx(b))).rejects.toThrow(/não encontrada/i)
    await expect(preparar.executar({ consultoria_id: 'xx', nome: 'a.pdf', tamanho: 10, confirmar: true }, ctx(b))).rejects.toThrow(/inválido/i)
    await expect(preparar.executar({ consultoria_id: C1, nome: 'a.pdf', tamanho: 10, confirmar: true }, ctx(b, 'comercial'))).rejects.toThrow(/papel|horas/i)
    expect(b.tabelas.consultoria_anexos).toHaveLength(0)
  })
})
