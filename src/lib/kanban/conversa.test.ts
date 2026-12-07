import { describe, expect, it } from 'vitest'
import { bancoFalso } from './testing/banco'
import { MAX_BYTES, apagarAnexo, apagarComentario, comentar, confirmarAnexo, linkDoAnexo, listarConversa, solicitarAnexo } from './conversa'

const TAREFA = 't1'
const ana = { id: 'u-ana', nome: 'Ana', role: 'advogado' }
const bia = { id: 'u-bia', nome: 'Bia', role: 'advogado' }
const socia = { id: 'u-socia', nome: 'Sócia', role: 'socio' }
const novo = () => bancoFalso({ kanban_tasks: [{ id: TAREFA }], kanban_comentarios: [], kanban_anexos: [] })

describe('comentários do cartão', () => {
  it('grava com o nome de quem escreveu e lista em ordem', async () => {
    const f = novo()
    await comentar(f.db, ana, TAREFA, '  Liguei para o cliente.  ')
    const { comentarios } = await listarConversa(f.db, TAREFA)
    expect(comentarios).toHaveLength(1)
    expect(comentarios[0]).toMatchObject({ autor_nome: 'Ana', autor_id: 'u-ana', texto: 'Liguei para o cliente.', origem: 'pedv' })
  })

  it('recusa comentário vazio e cartão que não existe', async () => {
    const f = novo()
    expect(await comentar(f.db, ana, TAREFA, '   ')).toMatchObject({ ok: false, status: 400 })
    expect(await comentar(f.db, ana, 'nao-existe', 'oi')).toMatchObject({ ok: false, status: 404 })
  })

  it('só quem escreveu (ou sócio) apaga', async () => {
    const f = novo()
    await comentar(f.db, ana, TAREFA, 'um')
    const id = f.tabelas.kanban_comentarios[0].id
    expect(await apagarComentario(f.db, bia, TAREFA, id)).toMatchObject({ ok: false, status: 403 })
    expect(await apagarComentario(f.db, socia, TAREFA, id)).toEqual({ ok: true })
    expect(f.tabelas.kanban_comentarios).toHaveLength(0)
  })

  it('o que veio do Trello não se apaga aqui (voltaria na próxima importação)', async () => {
    const f = novo()
    f.tabelas.kanban_comentarios.push({ id: 'c1', task_id: TAREFA, autor_id: 'u-ana', origem: 'trello' })
    expect(await apagarComentario(f.db, ana, TAREFA, 'c1')).toMatchObject({ ok: false, status: 409 })
  })
})

describe('anexos do cartão', () => {
  it('só aparece depois que o arquivo chega de verdade', async () => {
    const f = novo()
    const r = await solicitarAnexo(f.db, f.storage, ana, TAREFA, { nome: 'Petição Inicial.pdf', tamanho: 10, tipo: 'application/pdf' })
    if (!r.ok) throw new Error(r.erro)
    expect(r.caminho.startsWith(`${TAREFA}/`)).toBe(true)
    expect((await listarConversa(f.db, TAREFA)).anexos).toHaveLength(0)
    expect(await confirmarAnexo(f.db, f.storage, ana, TAREFA, r.anexoId)).toMatchObject({ ok: false, status: 409 })

    f.arquivos.set(r.caminho, 10)
    expect(await confirmarAnexo(f.db, f.storage, ana, TAREFA, r.anexoId)).toEqual({ ok: true })
    const { anexos } = await listarConversa(f.db, TAREFA)
    expect(anexos[0]).toMatchObject({ nome: 'Petição Inicial.pdf', temArquivo: true, autor_nome: 'Ana' })
    expect(JSON.stringify(anexos)).not.toContain(r.caminho) // o caminho do arquivo não vai para a tela
  })

  it('recusa arquivo vazio ou grande demais', async () => {
    const f = novo()
    expect(await solicitarAnexo(f.db, f.storage, ana, TAREFA, { nome: 'a.pdf', tamanho: 0 })).toMatchObject({ ok: false, status: 400 })
    expect(await solicitarAnexo(f.db, f.storage, ana, TAREFA, { nome: 'a.pdf', tamanho: MAX_BYTES + 1 })).toMatchObject({ ok: false, status: 413 })
  })

  it('baixa sempre como arquivo, com o nome original', async () => {
    const f = novo()
    f.tabelas.kanban_anexos.push({ id: 'a1', task_id: TAREFA, nome: 'laudo.html', caminho: 't1/x-laudo.html', pronto: true, origem: 'pedv' })
    const r = await linkDoAnexo(f.db, f.storage, TAREFA, 'a1')
    expect(r).toMatchObject({ ok: true })
    expect(r.ok && r.url).toContain('download=laudo.html')
  })

  it('link vindo do Trello só abre se for http', async () => {
    const f = novo()
    f.tabelas.kanban_anexos.push({ id: 'a1', task_id: TAREFA, nome: 'x', url: 'javascript:alert(1)', pronto: true, origem: 'trello' })
    expect(await linkDoAnexo(f.db, f.storage, TAREFA, 'a1')).toMatchObject({ ok: false })
  })

  it('apagar remove o arquivo junto, e só quem enviou ou sócio apaga', async () => {
    const f = novo()
    f.tabelas.kanban_anexos.push({ id: 'a1', task_id: TAREFA, nome: 'a.pdf', caminho: 't1/a.pdf', autor_id: 'u-ana', pronto: true, origem: 'pedv' })
    f.arquivos.set('t1/a.pdf', 1)
    expect(await apagarAnexo(f.db, f.storage, bia, TAREFA, 'a1')).toMatchObject({ ok: false, status: 403 })
    expect(await apagarAnexo(f.db, f.storage, ana, TAREFA, 'a1')).toEqual({ ok: true })
    expect(f.arquivos.size).toBe(0)
  })

  it('não acha anexo de outro cartão', async () => {
    const f = novo()
    f.tabelas.kanban_anexos.push({ id: 'a1', task_id: 'outro', nome: 'a.pdf', caminho: 'outro/a.pdf', pronto: true })
    expect(await linkDoAnexo(f.db, f.storage, TAREFA, 'a1')).toMatchObject({ ok: false, status: 404 })
  })
})
