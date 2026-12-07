import { describe, expect, it, vi } from 'vitest'
import { bancoFalso } from '@/lib/kanban/testing/banco'
import { copiarArquivos, importarHistorico, type FonteTrello } from './historico'

const cenario = () => bancoFalso({
  kanban_tasks: [{ id: 't1', origem: 'trello', origem_id: 'card1' }],
  trello_member_mappings: [{ trello_member_id: 'm-deb', profile_id: 'p-deb' }],
  kanban_comentarios: [], kanban_anexos: [],
})

const fonte = (mudar: Partial<FonteTrello> = {}): FonteTrello => ({
  comentarios: async () => [
    { id: 'acao1', cardId: 'card1', texto: 'SENTENÇA: procedência parcial', data: '2026-12-01T18:44:00Z', membroId: 'm-deb', membroNome: 'Debora Lage Brito' },
    { id: 'acao2', cardId: 'card-que-nao-esta-no-pedv', texto: 'x', data: '2026-12-01T00:00:00Z', membroId: null, membroNome: 'Alguém' },
  ],
  anexos: async () => [
    { id: 'anx1', cardId: 'card1', nome: 'sentenca.pdf', url: 'https://trello.com/1/cards/card1/attachments/anx1/download/sentenca.pdf', tamanho: 3, tipo: 'application/pdf', data: '2026-12-01T19:00:00Z', membroId: 'm-deb', enviado: true },
    { id: 'anx2', cardId: 'card1', nome: 'portal', url: 'https://pje.jus.br/x', tamanho: null, tipo: null, data: '2026-12-01T19:00:00Z', membroId: null, enviado: false },
  ],
  checklists: async () => [{ id: 'chk1', cardId: 'card1', nome: 'Providências', itens: [{ nome: 'Pagar custas', feito: true }, { nome: 'Recorrer', feito: false }] }],
  baixar: async () => new ArrayBuffer(3),
  ...mudar,
})

describe('importação do histórico do Trello', () => {
  it('traz comentários com autor e data originais e ignora cartão que não está no PEDV', async () => {
    const f = cenario()
    const r = await importarHistorico(f.db, fonte())
    expect(f.tabelas.kanban_comentarios.find(c => c.origem_id === 'acao1')).toMatchObject({
      task_id: 't1', autor_id: 'p-deb', autor_nome: 'Debora Lage Brito', criado_em: '2026-12-01T18:44:00Z', origem: 'trello',
    })
    expect(r).toMatchObject({ comentarios: 1, anexos: 2, checklists: 1, semCartao: 1 })
  })

  it('checklist vira um comentário legível', async () => {
    const f = cenario()
    await importarHistorico(f.db, fonte())
    expect(f.tabelas.kanban_comentarios.find(c => c.origem_id === 'checklist:chk1')?.texto).toBe('**Checklist: Providências**\n☑ Pagar custas\n☐ Recorrer')
  })

  it('rodar de novo não duplica', async () => {
    const f = cenario()
    await importarHistorico(f.db, fonte())
    await importarHistorico(f.db, fonte())
    expect(f.tabelas.kanban_comentarios).toHaveLength(2)
    expect(f.tabelas.kanban_anexos).toHaveLength(2)
  })

  it('anexo entra como link e depois o arquivo é copiado para o sistema', async () => {
    const f = cenario()
    await importarHistorico(f.db, fonte())
    expect(f.tabelas.kanban_anexos.every(a => a.pronto && a.url && !a.caminho)).toBe(true)

    const baixar = vi.fn(async () => new ArrayBuffer(3))
    const r = await copiarArquivos(f.db, f.storage, fonte({ baixar }))
    expect(r).toEqual({ copiados: 1, falhas: 0, restantes: 0 })
    expect(baixar).toHaveBeenCalledTimes(1) // o link externo não é baixado
    const arquivo = f.tabelas.kanban_anexos.find(a => a.origem_id === 'anx1')!
    expect(arquivo.caminho).toMatch(/^t1\//)
    expect(f.arquivos.get(arquivo.caminho)).toBe(3)
  })

  it('importar de novo não perde o arquivo já copiado', async () => {
    const f = cenario()
    await importarHistorico(f.db, fonte())
    await copiarArquivos(f.db, f.storage, fonte())
    await importarHistorico(f.db, fonte())
    expect(f.tabelas.kanban_anexos.find(a => a.origem_id === 'anx1')?.caminho).toMatch(/^t1\//)
  })

  it('falha de download fica registrada e não é repetida para sempre', async () => {
    const f = cenario()
    await importarHistorico(f.db, fonte())
    const r = await copiarArquivos(f.db, f.storage, fonte({ baixar: async () => { throw new Error('Trello 404') } }))
    expect(r).toEqual({ copiados: 0, falhas: 1, restantes: 0 })
    expect(f.tabelas.kanban_anexos.find(a => a.origem_id === 'anx1')?.falha).toContain('404')
  })
})
