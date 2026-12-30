import { describe, it, expect } from 'vitest'
import { formatarBloco, acrescentarBloco, temBloco, minutosDeLeitura, lerTipoEAvaliacao, type AtoClassificado } from './bloco'
import { calcularPrazoForense } from './calendario-forense'

const prazo = calcularPrazoForense({ disponibilizacao: '2026-12-15', dias: 15, tipo: 'uteis' })

const ato: AtoClassificado = {
  data: '2026-12-16',
  processo: '4197441-55.2013.8.13.0024',
  cliente: 'Carlos Henrique de Abreu Oliveira',
  area: 'Cível',
  disponibilizacao: '2026-12-15',
  oQueSaiu: 'Decisão interlocutória indeferiu a suspensão da execução.',
  dispositivo: 'Indeferiu a suspensão; manteve a penhora no rosto dos autos.',
  tipoAto: 'interlocutoria',
  cunhoDecisorio: true,
  avaliacao: 'desfavoravel',
  providencia: 'Indicar bens dos demais executados em 30 dias, sob pena de arquivamento.',
  prazoDias: 30,
  prazo,
  responsavelSugerido: 'Dr. Breno',
  motivoResponsavel: 'Caso do Cristiano vai para a coluna do Dr. Breno.',
  riscoImediato: null,
}

describe('bloco PRÉ-DEPURAÇÃO', () => {
  it('começa com o marcador e a data, e traz tipo e avaliação em linha lida por máquina', () => {
    const b = formatarBloco(ato)
    expect(b.split('\n')[0]).toBe('PRÉ-DEPURAÇÃO — 16/12/2026')
    expect(b).toContain('[tipo: interlocutoria | avaliação: desfavoravel]')
    expect(lerTipoEAvaliacao(b)).toEqual({ tipo: 'interlocutoria', avaliacao: 'desfavoravel' })
  })
  it('mostra as datas do prazo em dd/mm/aaaa e deixa claro que é sugestão a conferir', () => {
    const b = formatarBloco(ato)
    expect(b).toMatch(/Disponibilização 15\/12\/2026/)
    expect(b).toMatch(/publicação 16\/12\/2026/)
    expect(b).toMatch(/início 17\/12\/2026/)
    expect(b).toMatch(/08\/02\/2027/)
    expect(b).toMatch(/10\/02\/2027/) // alternativo
    expect(b).toMatch(/CONFERIR/)
  })
  it('responsável sempre um nome só, com o motivo', () => {
    const b = formatarBloco(ato)
    expect(b).toContain('Responsável sugerido: Dr. Breno')
    expect(b).toContain('Caso do Cristiano')
  })
  it('sem risco imediato escreve "nenhum identificado"; com risco, destaca', () => {
    expect(formatarBloco(ato)).toMatch(/Risco imediato: nenhum identificado/)
    expect(formatarBloco({ ...ato, riscoImediato: 'Precatório pode ser cancelado' })).toMatch(/Risco imediato: Precatório pode ser cancelado/)
  })
  it('mostra o aviso de que quem decide a providência é o responsável', () => {
    expect(formatarBloco(ato)).toMatch(/sugestão/i)
  })
})

describe('acrescentar sem apagar e sem duplicar', () => {
  it('mantém todo o texto original e põe o bloco depois', () => {
    const original = 'Publicação DJEN\nTexto original da publicação.'
    const novo = acrescentarBloco(original, formatarBloco(ato))
    expect(novo.startsWith(original)).toBe(true)
    expect(novo).toContain('PRÉ-DEPURAÇÃO — 16/12/2026')
  })
  it('descrição vazia ou nula também funciona', () => {
    expect(acrescentarBloco(null, 'BLOCO')).toBe('BLOCO')
    expect(acrescentarBloco('', 'BLOCO')).toBe('BLOCO')
  })
  it('se o cartão já tem bloco de pré-depuração, devolve a descrição intacta', () => {
    const uma = acrescentarBloco('Texto', formatarBloco(ato))
    const duas = acrescentarBloco(uma, formatarBloco({ ...ato, data: '2026-12-17' }))
    expect(duas).toBe(uma)
    expect(temBloco(uma)).toBe(true)
    expect(temBloco('Texto sem bloco')).toBe(false)
    expect(temBloco(null)).toBe(false)
  })
})

describe('horas da leitura (regra aprovada)', () => {
  it('mínimo de 4 min para despacho/decisão e 10 min para sentença/acórdão', () => {
    expect(minutosDeLeitura('despacho')).toBe(4)
    expect(minutosDeLeitura('interlocutoria')).toBe(4)
    expect(minutosDeLeitura('guia')).toBe(4)
    expect(minutosDeLeitura('sentenca')).toBe(10)
    expect(minutosDeLeitura('acordao')).toBe(10)
  })
})
