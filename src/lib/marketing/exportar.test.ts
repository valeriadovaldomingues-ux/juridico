import { describe, expect, it } from 'vitest'
import { paraCsv } from './exportar'

type Linha = { n: string; v: number | null }

describe('exportação CSV (abre direto no Excel em português)', () => {
  const col = [{ titulo: 'Nome', valor: (r: Linha) => r.n }, { titulo: 'Valor', valor: (r: Linha) => r.v }]

  it('começa com BOM UTF-8 e usa ponto e vírgula', () => {
    const s = paraCsv(col, [{ n: 'A', v: 1 }])
    expect(s.startsWith('﻿')).toBe(true)
    expect(s).toContain('Nome;Valor')
  })
  it('número com vírgula decimal', () => expect(paraCsv(col, [{ n: 'A', v: 1234.5 }])).toContain('A;1234,5'))
  it('NÃO INFORMADO sai vazio, nunca 0', () => {
    expect(paraCsv(col, [{ n: 'A', v: null }]).split('\r\n')[1]).toBe('A;')
  })
  it('zero informado sai 0', () => expect(paraCsv(col, [{ n: 'A', v: 0 }]).split('\r\n')[1]).toBe('A;0'))
  it('escapa aspas, ponto e vírgula e quebra de linha', () => {
    expect(paraCsv(col, [{ n: 'diz "oi"; ok\nfim', v: 1 }])).toContain('"diz ""oi""; ok\nfim";1')
  })
  it('neutraliza fórmulas (= + - @) em TEXTO, mas não em números negativos', () => {
    const s = paraCsv(col, [{ n: '=HYPERLINK("x")', v: -5 }, { n: '+cmd', v: 1 }, { n: '@x', v: 1 }])
    expect(s).toContain('"\'=HYPERLINK(""x"")";-5')
    expect(s).toContain("'+cmd;1")
    expect(s).toContain("'@x;1")
  })
})
