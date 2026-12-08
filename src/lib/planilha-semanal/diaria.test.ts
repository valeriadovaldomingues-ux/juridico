/* eslint-disable @typescript-eslint/no-explicit-any -- banco em memória só para o teste */
// "Este processo passou pela PLANILHA DIÁRIA?" — vale o número do processo E a data de disponibilização da publicação.
// Os casos abaixo vêm da conferência de 07/12 contra o Trello.
import { describe, expect, it, vi } from 'vitest'
import { comentarioRegistro, tituloRegistro, type PassagemDiaria } from './cartao'
import { destinoPedv, type CartaoArquivado } from './destino'
import { lerCartaoDiaria } from './historico'
import { fetchClosedCards } from '@/lib/trello/api'

const CNJ = '1000197-18.2020.4.01.3800'
const DIGITOS = '10001971820204013800'

const descDiaria = (data: string, entrada: string) =>
  `**Número CNJ:** ${CNJ}\n**Data de disponibilização:** ${data}\n\nCriado automaticamente pela Planilha Diária (monitoramento por OAB) em ${entrada} 08:12.`

const cartao = (extra: Partial<Parameters<typeof lerCartaoDiaria>[0]> = {}) => ({
  titulo: `${CNJ} - PUBLICAÇÃO DJEN 04/12 - TRF6 - 02ª Vara`, descricao: descDiaria('2026-12-04', '04/12/2026'),
  coluna: 'PLANILHA DIÁRIA', arquivado: false, criadoEm: '2026-12-07T15:00:00Z', ...extra,
})

describe('lerCartaoDiaria', () => {
  it('usa a data da publicação e o dia em que o cartão entrou na diária, não o dia em que foi criado no Kanban', () => {
    expect(lerCartaoDiaria(cartao())).toEqual({ cnj: DIGITOS, publicacao: '2026-12-04', entrada: '2026-12-04' })
  })
  it('vale em qualquer coluna e mesmo arquivado (cartão movido para uma pessoa ou concluído)', () => {
    expect(lerCartaoDiaria(cartao({ coluna: 'Marcelo' }))?.publicacao).toBe('2026-12-04')
    expect(lerCartaoDiaria(cartao({ coluna: 'CONCLUÍDOS', arquivado: true }))?.publicacao).toBe('2026-12-04')
    expect(lerCartaoDiaria(cartao({ titulo: `PRAZO! EMBARGOS - ${CNJ}`, coluna: 'Tuane' }))?.publicacao).toBe('2026-12-04')
  })
  it('cartão antigo da própria PLANILHA SEMANAL não é passagem pela diária', () => {
    expect(lerCartaoDiaria(cartao({ descricao: 'Card criado pela automação da PLANILHA SEMANAL.\nAUTOMACAO_PUBLICACOES=123', arquivado: true, coluna: 'CONCLUÍDOS' }))).toBeNull()
    expect(lerCartaoDiaria(cartao({ titulo: `⚠️ JÁ PASSOU NA DIÁRIA EM 30/11 | ${CNJ} | PUBLICAÇÃO DJEN 04/12`, descricao: '', coluna: 'Tuane' }))).toBeNull()
    expect(lerCartaoDiaria(cartao({ descricao: '', coluna: 'PLANILHA SEMANAL' }))).toBeNull()
  })
  it('cartão importado do Excel não é passagem pela diária', () => {
    expect(lerCartaoDiaria(cartao({ descricao: 'Incluído a partir dos casos visíveis da planilha semanal. Referência de importação: excel-visible-12', arquivado: true, coluna: 'CONCLUÍDOS' }))).toBeNull()
  })
  it('cartão feito à mão com "PUBLICAÇÃO DJEN dd/mm" no título conta, onde quer que esteja', () => {
    expect(lerCartaoDiaria(cartao({ descricao: '', coluna: 'Tuane', criadoEm: '2026-12-02T15:00:00Z', titulo: `${CNJ} - PUBLICAÇÃO DJEN 27/11 - TRF6` })))
      .toEqual({ cnj: DIGITOS, publicacao: '2026-11-27', entrada: '2026-12-02' })
  })
  it('publicação de dezembro em cartão criado em janeiro é do ano anterior', () => {
    expect(lerCartaoDiaria(cartao({ descricao: '', criadoEm: '2027-01-05T15:00:00Z', titulo: `${CNJ} - PUBLICAÇÃO DJEN 18/12` }))?.publicacao).toBe('2026-12-18')
  })
  it('cartão sem data é devolvido como indício, em qualquer coluna (a diária renomeada perde a data)', () => {
    const semData = { descricao: 'Acredito que os embargos serão só sobre os juros.', titulo: `Prazo! Embargos de Declaração - ${CNJ}` }
    expect(lerCartaoDiaria(cartao({ ...semData, coluna: 'PRAZOS CÍVEIS' }))).toEqual({ cnj: DIGITOS, publicacao: null, entrada: '2026-12-07' })
  })
  it('cartão que a coleta grava direto no Kanban usa a chave processo + data', () => {
    expect(lerCartaoDiaria(cartao({ descricao: '', titulo: 'sem número no título', coluna: 'Pesquisa automática DJEN (Planilha diária)', chaveIngest: `${DIGITOS}:2026-12-02` })))
      .toEqual({ cnj: DIGITOS, publicacao: '2026-12-02', entrada: '2026-12-07' })
  })
})

const pub = (id: string, data: string) => ({ id, data, tipo: 'Intimação', orgao: '1ª Vara', tribunal: 'TRF6', link: `https://x/${id}` })
const passagem = (publicacao: string | null, entrada: string, colunaAtual = 'CONCLUÍDOS'): PassagemDiaria => ({ publicacao, entrada, colunaAtual, referencia: 'cartão X' })
const base = { cnj: CNJ, diasUteisPrazo: 5, geradoEm: new Date('2026-12-07T11:00:00Z'), verificacaoCompleta: true }

describe('o que o cartão semanal afirma', () => {
  it('publicação antiga do mesmo processo não faz a nova constar como já passada', () => {
    const d = { ...base, publicacoes: [pub('1', '2026-12-04')], passagens: [passagem('2026-11-30', '2026-11-30')] }
    expect(tituloRegistro(d)).toMatch(/^🆕 NÃO LOCALIZADO NA DIÁRIA \| 1000197-18\.2020\.4\.01\.3800 \| PUBLICAÇÃO DJEN 04\/12/)
    expect(comentarioRegistro(d)).toContain('**não localizada**')
  })
  it('mesma data de publicação: já passou, com o dia da entrada', () => {
    const d = { ...base, publicacoes: [pub('1', '2026-12-04')], passagens: [passagem('2026-12-04', '2026-12-04')] }
    expect(tituloRegistro(d)).toBe(`⚠️ JÁ PASSOU NA DIÁRIA EM 04/12 | ATUAL: CONCLUÍDOS | ${CNJ} | PUBLICAÇÃO DJEN 04/12`)
  })
  it('com duas publicações e só uma na diária, o título aponta a que faltou', () => {
    const d = { ...base, publicacoes: [pub('1', '2026-12-01'), pub('2', '2026-12-03')], passagens: [passagem('2026-12-01', '2026-12-01')] }
    expect(tituloRegistro(d)).toMatch(/^🆕 NÃO LOCALIZADO NA DIÁRIA \| .* \| PUBLICAÇÃO DJEN 03\/12 \|/)
    const c = comentarioRegistro(d)
    expect(c).toMatch(/01\/12\/2026: \*\*passou pela diária\*\*/); expect(c).toMatch(/03\/12\/2026: \*\*não localizada\*\*/)
  })
  it('cartão sem data lançado depois da publicação pede conferência, não afirma nada', () => {
    const d = { ...base, publicacoes: [pub('1', '2026-12-04')], passagens: [passagem(null, '2026-12-07', 'PLANILHA DIÁRIA')] }
    expect(tituloRegistro(d)).toMatch(/^❔ SEM CONFIRMAÇÃO NA DIÁRIA/)
    expect(comentarioRegistro(d)).toContain('sem data de publicação')
  })
  it('cartão sem data anterior à publicação não serve de indício', () => {
    const d = { ...base, publicacoes: [pub('1', '2026-12-04')], passagens: [passagem(null, '2026-12-01')] }
    expect(tituloRegistro(d)).toMatch(/^🆕 NÃO LOCALIZADO/)
  })
  it('se parte do histórico não pôde ser lida, não afirma "não localizado"', () => {
    const d = { ...base, verificacaoCompleta: false, publicacoes: [pub('1', '2026-12-04')], passagens: [] }
    expect(tituloRegistro(d)).toMatch(/^❔ SEM CONFIRMAÇÃO NA DIÁRIA/)
    expect(comentarioRegistro(d)).toContain('não foi possível confirmar')
  })
})

// Banco falso: cada consulta devolve as linhas da tabela (o filtro fino é da própria rotina).
function db(tabelas: Record<string, unknown[]>, erro?: string) {
  return {
    from: (nome: string) => {
      const q: any = {
        select: () => q, eq: () => q, in: () => q, or: () => q, order: () => q, limit: () => q, ilike: () => q,
        then: (ok: any) => Promise.resolve(erro === nome ? { data: null, error: { message: 'falhou' } } : { data: tabelas[nome] ?? [], error: null }).then(ok),
      }
      return q
    },
  }
}
const lista = { trello_list_id: 'semanal', trello_list_name: 'PLANILHA SEMANAL', posicao: 1 }
const linha = (extra: Record<string, unknown> = {}) => ({
  id: 't1', titulo: `${CNJ} - PUBLICAÇÃO DJEN 04/12`, descricao: descDiaria('2026-12-04', '04/12/2026'), trello_list_nome: 'Marcelo',
  arquivado: false, arquivado_em: null, created_at: '2026-12-04T11:00:00Z', origem: 'trello', origem_id: 'card1', ...extra,
})
const arquivado = (extra: Partial<CartaoArquivado> = {}): CartaoArquivado =>
  ({ id: 'card9', name: `${CNJ} - PUBLICAÇÃO DJEN 30/11`, desc: descDiaria('2026-11-30', '30/11/2026'), lista: 'CONCLUÍDOS', ...extra })

describe('histórico lido do Kanban e dos arquivados do Trello', () => {
  it('junta o cartão do Kanban com o que foi arquivado no Trello antes de chegar ao Kanban', async () => {
    const ler = vi.fn(async () => [arquivado()])
    const h = await destinoPedv(db({ kanban_tasks: [linha()] }), lista, ler).historico([CNJ], '2026-11-30')
    expect(ler).toHaveBeenCalledWith('2026-11-30')
    expect(h.completo).toBe(true)
    expect(h.porCnj.get(DIGITOS)!.map(p => [p.publicacao, p.entrada, p.colunaAtual])).toEqual([
      ['2026-12-04', '2026-12-04', 'Marcelo'],
      ['2026-11-30', '2026-11-30', 'CONCLUÍDOS (arquivado no Trello)'],
    ])
  })
  it('não conta duas vezes o cartão arquivado que já está no Kanban', async () => {
    const h = await destinoPedv(db({ kanban_tasks: [linha()] }), lista, async () => [arquivado({ id: 'card1' })]).historico([CNJ], '2026-11-30')
    expect(h.porCnj.get(DIGITOS)).toHaveLength(1)
  })
  it('cartão de teste da coleta (arquivado sem nunca ter aparecido no quadro) não conta', async () => {
    const sombra = linha({ origem: 'automacao', origem_id: `${DIGITOS}:2026-12-04`, arquivado: true, arquivado_em: null })
    const h = await destinoPedv(db({ kanban_tasks: [sombra] }), lista, async () => []).historico([CNJ], '2026-11-30')
    expect(h.porCnj.get(DIGITOS)).toBeUndefined()
  })
  it('falha ao ler o Trello deixa a verificação incompleta, sem vazar chave no aviso', async () => {
    const h = await destinoPedv(db({}), lista, async () => { throw new Error('falhou em https://api.trello.com/1/x?key=abc&token=def') }).historico([CNJ], '2026-11-30')
    expect(h.completo).toBe(false)
    expect(h.avisos.join(' ')).toContain('Trello'); expect(h.avisos.join(' ')).not.toMatch(/abc|def/)
  })
  it('falha ao ler o Kanban também deixa a verificação incompleta', async () => {
    const h = await destinoPedv(db({}, 'kanban_tasks'), lista, async () => []).historico([CNJ], '2026-11-30')
    expect(h.completo).toBe(false)
  })
})

describe('cartão da diária renomeado e sem descrição (caso 4001890, 01/12)', () => {
  const idDe = (iso: string) => Math.floor(Date.parse(iso) / 1000).toString(16) + '0000000000000000'
  const renomeado = linha({ titulo: `Prazo! Embargos de Declaração - ${CNJ}`, descricao: '', trello_list_nome: 'PRAZOS CÍVEIS', created_at: '2026-12-07T12:00:00Z', origem_id: idDe('2026-12-01T11:20:00Z') })
  it('usa o dia em que o cartão nasceu no Trello e pede conferência em vez de dizer "não localizado"', async () => {
    const h = await destinoPedv(db({ kanban_tasks: [renomeado] }), lista, async () => []).historico([CNJ], '2026-12-01')
    expect(h.porCnj.get(DIGITOS)![0]).toMatchObject({ publicacao: null, entrada: '2026-12-01', colunaAtual: 'PRAZOS CÍVEIS' })
    const t = tituloRegistro({ ...base, publicacoes: [pub('1', '2026-12-01')], passagens: h.porCnj.get(DIGITOS)! })
    expect(t).toMatch(/^❔ SEM CONFIRMAÇÃO NA DIÁRIA/)
  })
})

describe('fetchClosedCards', () => {
  it('pede só os arquivados criados desde a data e segue de página em página', async () => {
    const pagina = Array.from({ length: 1000 }, (_, i) => ({ id: `b${String(i).padStart(4, '0')}` }))
    const urls: string[] = []
    vi.stubGlobal('fetch', vi.fn(async (url: string) => { urls.push(url); return new Response(JSON.stringify(urls.length === 1 ? pagina : [{ id: 'a1' }])) }))
    const r = await fetchClosedCards('quadro', '2026-11-30', 'k', 't')
    vi.unstubAllGlobals()
    expect(r).toHaveLength(1001)
    expect(urls[0]).toContain('filter=closed'); expect(urls[0]).toContain('since=2026-11-30'); expect(urls[0]).toContain('limit=1000')
    expect(urls[1]).toContain('before=b0000')
  })
})
