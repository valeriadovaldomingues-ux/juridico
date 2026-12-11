import { describe, expect, it } from 'vitest'
import { bancoFalso } from '@/lib/kanban/testing/banco'
import {
  adicionarRegistro, apagarAnexo, apagarConsultoria, apagarHoras, apagarRegistro, confirmarAnexo, criarConsultoria, editarConsultoria,
  editarHoras, lancarHoras, linkDoAnexo, listarConsultorias, obterConsultoria, solicitarAnexo,
} from './servidor'
import { MAX_BYTES } from './tipos'

const debora = { id: 'u-debora', nome: 'Débora', role: 'advogado' }
const bia = { id: 'u-bia', nome: 'Bia', role: 'estagiario' }
const gerente = { id: 'u-ger', nome: 'Gerente', role: 'gerente' }
const socia = { id: 'u-socia', nome: 'Sócia', role: 'socio' }

const novo = () => bancoFalso({
  clientes: [{ id: 'c1', nome: 'Alfa Ltda' }, { id: 'c2', nome: 'Beta SA' }],
  profiles: [{ id: 'u-debora', nome: 'Débora' }, { id: 'u-bia', nome: 'Bia' }],
  consultorias: [], consultoria_registros: [], consultoria_anexos: [], agenda_time_entries: [], agenda_items: [],
})

async function criada(f: ReturnType<typeof novo>, extra: Record<string, unknown> = {}) {
  const r = await criarConsultoria(f.db, debora, { titulo: 'Rescisão de contrato', cliente_id: 'c1', ...extra })
  if (!r.ok) throw new Error(r.erro)
  return r.id
}

describe('criar consultoria', () => {
  it('grava com cliente, título limpo, status inicial e quem lançou', async () => {
    const f = novo()
    const r = await criarConsultoria(f.db, debora, { titulo: '  Rescisão   de contrato ', cliente_id: 'c1', area: ' Trabalhista ', descricao: 'Dúvida sobre aviso prévio', responsavel_id: 'u-bia' })
    expect(r.ok).toBe(true)
    expect(f.tabelas.consultorias[0]).toMatchObject({
      titulo: 'Rescisão de contrato', cliente_id: 'c1', area: 'Trabalhista', status: 'em_andamento',
      criado_por: 'u-debora', responsavel_id: 'u-bia', descricao: 'Dúvida sobre aviso prévio',
    })
    expect(f.tabelas.consultorias[0].data_pedido).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })

  it('exige título e um cliente que exista', async () => {
    const f = novo()
    expect(await criarConsultoria(f.db, debora, { titulo: '   ', cliente_id: 'c1' })).toMatchObject({ ok: false, status: 400 })
    expect(await criarConsultoria(f.db, debora, { titulo: 'X' })).toMatchObject({ ok: false, status: 400 })
    expect(await criarConsultoria(f.db, debora, { titulo: 'X', cliente_id: 'nao-existe' })).toMatchObject({ ok: false, status: 404 })
    expect(f.tabelas.consultorias).toHaveLength(0)
  })

  it('recusa responsável que não existe e data de pedido inválida', async () => {
    const f = novo()
    expect(await criarConsultoria(f.db, debora, { titulo: 'X', cliente_id: 'c1', responsavel_id: 'ninguem' })).toMatchObject({ ok: false, status: 404 })
    expect(await criarConsultoria(f.db, debora, { titulo: 'X', cliente_id: 'c1', data_pedido: '31/02/2026' })).toMatchObject({ ok: false, status: 400 })
  })
})

describe('listar consultorias', () => {
  it('mostra cliente, responsável e quantos e-mails e arquivos cada uma tem, a mais mexida primeiro', async () => {
    const f = novo()
    const a = await criada(f, { titulo: 'Primeira', responsavel_id: 'u-bia' })
    const b = await criada(f, { titulo: 'Segunda', cliente_id: 'c2' })
    await adicionarRegistro(f.db, debora, a, { tipo: 'email_recebido', texto: 'Olá' })
    await adicionarRegistro(f.db, debora, a, { tipo: 'resposta_enviada', texto: 'Oi' })
    const lista = await listarConsultorias(f.db)
    expect(lista.map(c => c.titulo)).toEqual(['Primeira', 'Segunda'])
    expect(lista[0]).toMatchObject({ cliente_nome: 'Alfa Ltda', responsavel_nome: 'Bia', registros: 2, anexos: 0 })
    expect(lista[1]).toMatchObject({ id: b, cliente_nome: 'Beta SA', responsavel_nome: null, registros: 0 })
  })

  it('arquivadas ficam de fora, a menos que se peça', async () => {
    const f = novo()
    const a = await criada(f)
    await editarConsultoria(f.db, debora, a, { status: 'arquivada' })
    expect(await listarConsultorias(f.db)).toHaveLength(0)
    expect(await listarConsultorias(f.db, { incluirArquivadas: true })).toHaveLength(1)
  })

  it('arquivo que ainda não chegou não conta', async () => {
    const f = novo()
    const a = await criada(f)
    await solicitarAnexo(f.db, f.storage, debora, a, { nome: 'a.pdf', tamanho: 10 })
    expect((await listarConsultorias(f.db))[0].anexos).toBe(0)
  })
})

describe('abrir uma consultoria', () => {
  it('traz os registros do mais recente para o mais antigo e não expõe o caminho do arquivo', async () => {
    const f = novo()
    const a = await criada(f)
    await adicionarRegistro(f.db, debora, a, { tipo: 'email_recebido', texto: 'Pergunta', data_ref: '2026-12-01' })
    await adicionarRegistro(f.db, debora, a, { tipo: 'resposta_enviada', texto: 'Resposta', data_ref: '2026-12-03' })
    const s = await solicitarAnexo(f.db, f.storage, debora, a, { nome: 'parecer.pdf', tamanho: 10, categoria: 'resposta_enviada' })
    if (!s.ok) throw new Error(s.erro)
    f.arquivos.set(s.caminho, 10)
    await confirmarAnexo(f.db, f.storage, debora, a, s.anexoId)

    const c = await obterConsultoria(f.db, a)
    if (!c) throw new Error('não achou')
    expect(c.registros.map(r => r.texto)).toEqual(['Resposta', 'Pergunta'])
    expect(c.anexos).toHaveLength(1)
    expect(c.anexos[0]).toMatchObject({ nome: 'parecer.pdf', categoria: 'resposta_enviada', autor_nome: 'Débora' })
    expect(JSON.stringify(c)).not.toContain(s.caminho)
    expect(c).toMatchObject({ cliente_nome: 'Alfa Ltda' })
  })

  it('devolve nulo se não existe', async () => {
    expect(await obterConsultoria(novo().db, 'nada')).toBeNull()
  })
})

describe('editar consultoria', () => {
  it('muda só o que foi enviado', async () => {
    const f = novo()
    const a = await criada(f, { area: 'Cível' })
    expect(await editarConsultoria(f.db, bia, a, { titulo: 'Novo título', responsavel_id: 'u-bia' })).toEqual({ ok: true })
    expect(f.tabelas.consultorias[0]).toMatchObject({ titulo: 'Novo título', area: 'Cível', responsavel_id: 'u-bia', cliente_id: 'c1' })
  })

  it('concluir marca a data; reabrir limpa', async () => {
    const f = novo()
    const a = await criada(f)
    await editarConsultoria(f.db, debora, a, { status: 'concluida' })
    expect(f.tabelas.consultorias[0].concluida_em).toBeTruthy()
    await editarConsultoria(f.db, debora, a, { status: 'em_andamento' })
    expect(f.tabelas.consultorias[0].concluida_em).toBeNull()
  })

  it('recusa status inválido, título vazio, cliente inexistente e consultoria que não existe', async () => {
    const f = novo()
    const a = await criada(f)
    expect(await editarConsultoria(f.db, debora, a, { status: 'qualquer' })).toMatchObject({ ok: false, status: 400 })
    expect(await editarConsultoria(f.db, debora, a, { titulo: '  ' })).toMatchObject({ ok: false, status: 400 })
    expect(await editarConsultoria(f.db, debora, a, { cliente_id: 'x' })).toMatchObject({ ok: false, status: 404 })
    expect(await editarConsultoria(f.db, debora, 'nada', { titulo: 'Y' })).toMatchObject({ ok: false, status: 404 })
  })
})

describe('registros (e-mails e respostas coladas)', () => {
  it('guarda o texto como veio, com tipo, data e autor', async () => {
    const f = novo()
    const a = await criada(f)
    const texto = 'De: cliente@alfa.com\nAssunto: Aviso\n\nBoa tarde,\n  podemos demitir?\n'
    const r = await adicionarRegistro(f.db, bia, a, { tipo: 'email_recebido', assunto: ' Aviso prévio ', texto, data_ref: '2026-12-02' })
    expect(r.ok).toBe(true)
    expect(f.tabelas.consultoria_registros[0]).toMatchObject({
      consultoria_id: a, tipo: 'email_recebido', assunto: 'Aviso prévio', texto: texto.trim(), data_ref: '2026-12-02', autor_id: 'u-bia', autor_nome: 'Bia',
    })
  })

  it('sem data, usa hoje; mexer na consultoria atualiza a data de atividade', async () => {
    const f = novo()
    const a = await criada(f)
    f.tabelas.consultorias[0].atualizado_em = '2020-01-01T00:00:00.000Z'
    await adicionarRegistro(f.db, debora, a, { tipo: 'nota', texto: 'Liguei' })
    expect(f.tabelas.consultoria_registros[0].data_ref).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(f.tabelas.consultorias[0].atualizado_em > '2020-01-01').toBe(true)
  })

  it('recusa texto vazio, tipo inválido, data inválida, texto gigante e consultoria inexistente', async () => {
    const f = novo()
    const a = await criada(f)
    expect(await adicionarRegistro(f.db, debora, a, { tipo: 'nota', texto: '  ' })).toMatchObject({ ok: false, status: 400 })
    expect(await adicionarRegistro(f.db, debora, a, { tipo: 'sms', texto: 'oi' })).toMatchObject({ ok: false, status: 400 })
    expect(await adicionarRegistro(f.db, debora, a, { tipo: 'nota', texto: 'oi', data_ref: 'ontem' })).toMatchObject({ ok: false, status: 400 })
    expect(await adicionarRegistro(f.db, debora, a, { tipo: 'nota', texto: 'a'.repeat(60001) })).toMatchObject({ ok: false, status: 413 })
    expect(await adicionarRegistro(f.db, debora, 'nada', { tipo: 'nota', texto: 'oi' })).toMatchObject({ ok: false, status: 404 })
  })

  it('só quem escreveu, gerente ou sócio apaga', async () => {
    const f = novo()
    const a = await criada(f)
    await adicionarRegistro(f.db, debora, a, { tipo: 'nota', texto: 'um' })
    const id = f.tabelas.consultoria_registros[0].id
    expect(await apagarRegistro(f.db, bia, a, id)).toMatchObject({ ok: false, status: 403 })
    expect(await apagarRegistro(f.db, gerente, a, id)).toEqual({ ok: true })
    expect(f.tabelas.consultoria_registros).toHaveLength(0)
    expect(await apagarRegistro(f.db, socia, a, id)).toMatchObject({ ok: false, status: 404 })
  })
})

describe('anexos (e-mails e respostas em arquivo)', () => {
  it('só aparece depois que o arquivo chega de verdade', async () => {
    const f = novo()
    const a = await criada(f)
    const r = await solicitarAnexo(f.db, f.storage, debora, a, { nome: 'E-mail do cliente.eml', tamanho: 10, tipo: 'message/rfc822', categoria: 'email_recebido' })
    if (!r.ok) throw new Error(r.erro)
    expect(r.caminho.startsWith(`${a}/`)).toBe(true)
    expect((await obterConsultoria(f.db, a))?.anexos).toHaveLength(0)
    expect(await confirmarAnexo(f.db, f.storage, debora, a, r.anexoId)).toMatchObject({ ok: false, status: 409 })

    f.arquivos.set(r.caminho, 10)
    expect(await confirmarAnexo(f.db, f.storage, debora, a, r.anexoId)).toEqual({ ok: true })
    expect((await obterConsultoria(f.db, a))?.anexos[0]).toMatchObject({ nome: 'E-mail do cliente.eml', categoria: 'email_recebido' })
  })

  it('categoria desconhecida vira "outro"; recusa vazio, grande demais e consultoria inexistente', async () => {
    const f = novo()
    const a = await criada(f)
    const r = await solicitarAnexo(f.db, f.storage, debora, a, { nome: 'a.pdf', tamanho: 5, categoria: 'xyz' })
    expect(r.ok && f.tabelas.consultoria_anexos[0].categoria).toBe('outro')
    expect(await solicitarAnexo(f.db, f.storage, debora, a, { nome: 'b.pdf', tamanho: 0 })).toMatchObject({ ok: false, status: 400 })
    expect(await solicitarAnexo(f.db, f.storage, debora, a, { nome: 'c.pdf', tamanho: MAX_BYTES + 1 })).toMatchObject({ ok: false, status: 413 })
    expect(await solicitarAnexo(f.db, f.storage, debora, 'nada', { nome: 'd.pdf', tamanho: 5 })).toMatchObject({ ok: false, status: 404 })
  })

  it('só quem enviou confirma o próprio envio', async () => {
    const f = novo()
    const a = await criada(f)
    const r = await solicitarAnexo(f.db, f.storage, debora, a, { nome: 'a.pdf', tamanho: 10 })
    if (!r.ok) throw new Error(r.erro)
    f.arquivos.set(r.caminho, 10)
    expect(await confirmarAnexo(f.db, f.storage, bia, a, r.anexoId)).toMatchObject({ ok: false, status: 404 })
  })

  it('o link é temporário, força baixar e vem do arquivo pronto', async () => {
    const f = novo()
    const a = await criada(f)
    const r = await solicitarAnexo(f.db, f.storage, debora, a, { nome: 'parecer.pdf', tamanho: 10 })
    if (!r.ok) throw new Error(r.erro)
    expect(await linkDoAnexo(f.db, f.storage, a, r.anexoId)).toMatchObject({ ok: false, status: 404 }) // ainda não confirmado
    f.arquivos.set(r.caminho, 10)
    await confirmarAnexo(f.db, f.storage, debora, a, r.anexoId)
    const l = await linkDoAnexo(f.db, f.storage, a, r.anexoId)
    expect(l.ok && l.url).toContain('download=parecer.pdf')
  })

  it('apagar tira o arquivo do Storage; só autor, gerente ou sócio', async () => {
    const f = novo()
    const a = await criada(f)
    const r = await solicitarAnexo(f.db, f.storage, debora, a, { nome: 'a.pdf', tamanho: 10 })
    if (!r.ok) throw new Error(r.erro)
    f.arquivos.set(r.caminho, 10)
    await confirmarAnexo(f.db, f.storage, debora, a, r.anexoId)
    expect(await apagarAnexo(f.db, f.storage, bia, a, r.anexoId)).toMatchObject({ ok: false, status: 403 })
    expect(await apagarAnexo(f.db, f.storage, socia, a, r.anexoId)).toEqual({ ok: true })
    expect(f.tabelas.consultoria_anexos).toHaveLength(0)
    expect(f.arquivos.has(r.caminho)).toBe(false)
  })
})

describe('apagar consultoria', () => {
  it('só sócio; leva junto os registros, os anexos e os arquivos', async () => {
    const f = novo()
    const a = await criada(f)
    await adicionarRegistro(f.db, debora, a, { tipo: 'nota', texto: 'um' })
    const r = await solicitarAnexo(f.db, f.storage, debora, a, { nome: 'a.pdf', tamanho: 10 })
    if (!r.ok) throw new Error(r.erro)
    f.arquivos.set(r.caminho, 10)
    await confirmarAnexo(f.db, f.storage, debora, a, r.anexoId)

    expect(await apagarConsultoria(f.db, f.storage, gerente, a)).toMatchObject({ ok: false, status: 403 })
    expect(f.tabelas.consultorias).toHaveLength(1)
    expect(await apagarConsultoria(f.db, f.storage, socia, a)).toEqual({ ok: true })
    expect(f.tabelas.consultorias).toHaveLength(0)
    expect(f.tabelas.consultoria_registros).toHaveLength(0)
    expect(f.tabelas.consultoria_anexos).toHaveLength(0)
    expect(f.arquivos.size).toBe(0)
    expect(await apagarConsultoria(f.db, f.storage, socia, a)).toMatchObject({ ok: false, status: 404 })
  })
})


describe('horas dentro da consultoria', () => {
  const duracao = (extra: Record<string, unknown> = {}) => ({ data: '2026-12-08', modo: 'duracao', horas: 1, minutos: 30, descricao: 'Análise do acordo coletivo', ...extra })

  it('grava a hora ligada à consultoria e ao cliente dela, sem criar item na Agenda', async () => {
    const f = novo()
    const a = await criada(f)
    const r = await lancarHoras(f.db, debora, a, duracao())
    expect(r.ok).toBe(true)
    expect(f.tabelas.agenda_items).toHaveLength(0)
    expect(f.tabelas.agenda_time_entries).toHaveLength(1)
    expect(f.tabelas.agenda_time_entries[0]).toMatchObject({
      consultoria_id: a, cliente_id: 'c1', agenda_item_id: null, processo_id: null, criado_por: 'u-debora',
      descricao_atividade: 'Análise do acordo coletivo', usa_duracao_manual: true, duracao_manual_minutos: 90,
      cobravel: true, status_cobranca: 'pendente', valor_hora: null, valor_total: null,
    })
  })

  it('aceita início e fim em vez de duração, e sem descrição usa o assunto da consultoria', async () => {
    const f = novo()
    const a = await criada(f)
    const r = await lancarHoras(f.db, debora, a, { data: '2026-12-08', modo: 'periodo', inicio: '09:00', fim: '10:15', descricao: '' })
    expect(r.ok).toBe(true)
    expect(f.tabelas.agenda_time_entries[0]).toMatchObject({
      usa_duracao_manual: false, duracao_calculada_minutos: 75, descricao_atividade: 'Rescisão de contrato',
    })
  })

  it('hora não cobrável fica fora da cobrança', async () => {
    const f = novo()
    const a = await criada(f)
    await lancarHoras(f.db, debora, a, duracao({ cobravel: false }))
    expect(f.tabelas.agenda_time_entries[0]).toMatchObject({ cobravel: false, status_cobranca: 'nao_faturavel' })
  })

  it('recusa tempo inválido, consultoria que não existe e consultoria sem cliente', async () => {
    const f = novo()
    const a = await criada(f)
    expect(await lancarHoras(f.db, debora, a, duracao({ horas: 0, minutos: 0 }))).toMatchObject({ ok: false, status: 400 })
    expect(await lancarHoras(f.db, debora, a, duracao({ data: '08/12/2026' }))).toMatchObject({ ok: false, status: 400 })
    expect(await lancarHoras(f.db, debora, 'nao-existe', duracao())).toMatchObject({ ok: false, status: 404 })
    f.tabelas.consultorias[0].cliente_id = null
    expect(await lancarHoras(f.db, debora, a, duracao())).toMatchObject({ ok: false, status: 400 })
    expect(f.tabelas.agenda_time_entries).toHaveLength(0)
  })

  it('aparece na consultoria com o total, sem valores em dinheiro nem o caminho de nada', async () => {
    const f = novo()
    const a = await criada(f)
    await lancarHoras(f.db, debora, a, duracao())
    await lancarHoras(f.db, bia, a, duracao({ data: '2026-12-09', horas: 0, minutos: 45, descricao: 'Reunião' }))
    f.tabelas.agenda_time_entries[0].valor_hora = 500
    f.tabelas.agenda_time_entries[0].valor_total = 750
    const c = await obterConsultoria(f.db, a)
    expect(c?.total_minutos).toBe(135)
    expect(c?.horas.map(h => [h.data, h.minutos, h.autor_nome])).toEqual([['2026-12-09', 45, 'Bia'], ['2026-12-08', 90, 'Débora']])
    expect(JSON.stringify(c?.horas)).not.toMatch(/valor|750|500/)
    expect((await listarConsultorias(f.db))[0].minutos).toBe(135)
  })

  it('só soma as horas da própria consultoria', async () => {
    const f = novo()
    const a = await criada(f)
    const b = await criada(f, { titulo: 'Outra' })
    await lancarHoras(f.db, debora, a, duracao())
    expect((await obterConsultoria(f.db, b))?.total_minutos).toBe(0)
  })

  it('editar: quem lançou, gerente e sócio; os demais não', async () => {
    const f = novo()
    const a = await criada(f)
    await lancarHoras(f.db, debora, a, duracao())
    const id = f.tabelas.agenda_time_entries[0].id as string
    expect(await editarHoras(f.db, bia, a, id, duracao({ minutos: 0, horas: 2 }))).toMatchObject({ ok: false, status: 403 })
    expect(await editarHoras(f.db, debora, a, id, duracao({ horas: 2, minutos: 0, descricao: 'Revisão' }))).toEqual({ ok: true })
    expect(f.tabelas.agenda_time_entries[0]).toMatchObject({ duracao_manual_minutos: 120, descricao_atividade: 'Revisão', criado_por: 'u-debora' })
    expect(await editarHoras(f.db, gerente, a, id, duracao({ horas: 3, minutos: 0 }))).toEqual({ ok: true })
    expect(await editarHoras(f.db, debora, 'outra', id, duracao())).toMatchObject({ ok: false, status: 404 })
  })

  it('apagar: quem lançou, gerente e sócio; hora já faturada não se apaga', async () => {
    const f = novo()
    const a = await criada(f)
    await lancarHoras(f.db, debora, a, duracao())
    await lancarHoras(f.db, debora, a, duracao({ descricao: 'Segunda' }))
    const [um, dois] = f.tabelas.agenda_time_entries.map(h => h.id as string)
    expect(await apagarHoras(f.db, bia, a, um)).toMatchObject({ ok: false, status: 403 })
    expect(await apagarHoras(f.db, debora, a, um)).toEqual({ ok: true })
    f.tabelas.agenda_time_entries[0].status_cobranca = 'faturado'
    expect(await apagarHoras(f.db, socia, a, dois)).toMatchObject({ ok: false, status: 409 })
    expect(f.tabelas.agenda_time_entries).toHaveLength(1)
  })

  it('trocar o cliente da consultoria leva as horas junto; com hora faturada não deixa', async () => {
    const f = novo()
    const a = await criada(f)
    await lancarHoras(f.db, debora, a, duracao())
    expect(await editarConsultoria(f.db, debora, a, { cliente_id: 'c2' })).toEqual({ ok: true })
    expect(f.tabelas.agenda_time_entries[0].cliente_id).toBe('c2')
    f.tabelas.agenda_time_entries[0].status_cobranca = 'faturado'
    expect(await editarConsultoria(f.db, debora, a, { cliente_id: 'c1' })).toMatchObject({ ok: false, status: 409 })
    expect(f.tabelas.agenda_time_entries[0].cliente_id).toBe('c2')
    expect(f.tabelas.consultorias[0].cliente_id).toBe('c2')
  })

  it('a consultoria com horas lançadas não é apagada: use Arquivar', async () => {
    const f = novo()
    const a = await criada(f)
    await lancarHoras(f.db, debora, a, duracao())
    expect(await apagarConsultoria(f.db, f.storage, socia, a)).toMatchObject({ ok: false, status: 409 })
    expect(f.tabelas.consultorias).toHaveLength(1)
    expect(f.tabelas.agenda_time_entries).toHaveLength(1)
  })

  it('papel que não lança horas no escritório (comercial) não lança, corrige nem apaga', async () => {
    const f = novo()
    const a = await criada(f)
    const comercial = { id: 'u-com', nome: 'Comercial', role: 'comercial' }
    expect(await lancarHoras(f.db, comercial, a, duracao())).toMatchObject({ ok: false, status: 403 })
    expect(f.tabelas.agenda_time_entries).toHaveLength(0)
    await lancarHoras(f.db, debora, a, duracao())
    const id = f.tabelas.agenda_time_entries[0].id as string
    expect(await editarHoras(f.db, { ...comercial, id: 'u-debora' }, a, id, duracao())).toMatchObject({ ok: false, status: 403 })
    expect(await apagarHoras(f.db, { ...comercial, id: 'u-debora' }, a, id)).toMatchObject({ ok: false, status: 403 })
    expect(f.tabelas.agenda_time_entries).toHaveLength(1)
  })
})
