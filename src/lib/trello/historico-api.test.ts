import { afterEach, describe, expect, it, vi } from 'vitest'
import { fonteDoTrello } from './historico-api'

const json = (d: unknown) => new Response(JSON.stringify(d), { status: 200 })
const acao = (i: number) => ({ id: `a${String(i).padStart(5, '0')}`, date: '2026-12-01T00:00:00Z', data: { card: { id: 'c1' }, text: 't' }, idMemberCreator: 'm', memberCreator: { fullName: 'Fulana' } })
afterEach(() => vi.unstubAllGlobals())

describe('leitura do histórico na API do Trello', () => {
  it('pagina os comentários até acabar', async () => {
    const f = vi.fn()
      .mockResolvedValueOnce(json(Array.from({ length: 1000 }, (_, i) => acao(2000 - i)))) // o Trello manda do mais novo ao mais antigo
      .mockResolvedValueOnce(json([acao(1)]))
    vi.stubGlobal('fetch', f)
    expect(await fonteDoTrello('b1', 'k', 't').comentarios()).toHaveLength(1001)
    expect(String(f.mock.calls[1][0])).toContain('before=a01001')
  })

  it('só manda a credencial para o Trello', async () => {
    const f = vi.fn(async () => new Response('x'))
    vi.stubGlobal('fetch', f)
    const fonte = fonteDoTrello('b1', 'k', 't')
    await fonte.baixar('https://trello.com/1/cards/c/attachments/a/download/x.pdf')
    expect((f.mock.calls[0] as unknown as [string, RequestInit])[1].headers).toMatchObject({ Authorization: 'OAuth oauth_consumer_key="k", oauth_token="t"' })
    await expect(fonte.baixar('https://malicioso.example/x')).rejects.toThrow()
    await expect(fonte.baixar('https://trello.com.malicioso.example/x')).rejects.toThrow()
    expect(f).toHaveBeenCalledTimes(1)
  })

  it('o erro nunca carrega a credencial', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('nope', { status: 401 })))
    await expect(fonteDoTrello('b1', 'chave-secreta', 'token-secreto').comentarios()).rejects.toThrow(/^Trello 401$/)
  })
})
