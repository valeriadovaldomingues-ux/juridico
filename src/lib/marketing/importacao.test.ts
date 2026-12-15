import { describe, expect, it } from 'vitest'
import { lerCsv, planejarImportacao } from './importacao'

const CAMPS = [{ id: 'c1', nome: 'Meta — Raio-X Trabalhista' }, { id: 'c2', nome: 'Google Ads: Pesquisa' }]
const plano = (csv: string, existentes: Array<{ campanha_id: string; data: string; valor: number }> = []) => planejarImportacao(csv, CAMPS, existentes)

describe('leitor de CSV', () => {
  it('detecta ; ou , e ignora BOM e CRLF', () => {
    expect(lerCsv('﻿a;b\r\n1;2\r\n')).toEqual([['a', 'b'], ['1', '2']])
    expect(lerCsv('a,b\n1,2')).toEqual([['a', 'b'], ['1', '2']])
  })
  it('respeita aspas, separador e quebra de linha dentro do campo', () => {
    expect(lerCsv('a;b\n"x;y";"linha1\nlinha2"')[1]).toEqual(['x;y', 'linha1\nlinha2'])
    expect(lerCsv('a;b\n"diz ""oi""";2')[1]).toEqual(['diz "oi"', '2'])
  })
  it('descarta linhas totalmente vazias', () => {
    expect(lerCsv('a;b\n\n1;2\n;\n')).toEqual([['a', 'b'], ['1', '2']])
  })
})

describe('plano de importação de investimentos (simula antes de gravar)', () => {
  it('lê linha válida, casando a campanha sem diferenciar acento/caixa', () => {
    const r = plano('campanha;data;valor\nmeta - raio-x trabalhista;2026-12-01;150,50')
    expect(r.ok && r.linhas[0]).toMatchObject({ status: 'ok', campanha_id: 'c1', data: '2026-12-01', valor: 150.5 })
  })
  it('aceita datas DD/MM/AAAA e valores com R$ e milhar', () => {
    const r = plano('campanha;data;valor_investido\nGoogle Ads: Pesquisa;05/12/2026;R$ 1.234,56')
    expect(r.ok && r.linhas[0]).toMatchObject({ status: 'ok', data: '2026-12-05', valor: 1234.56 })
  })
  it('valor vazio é erro, NUNCA zero', () => {
    const r = plano('campanha;data;valor\nGoogle Ads: Pesquisa;2026-12-01;')
    expect(r.ok && r.linhas[0].status).toBe('erro')
    expect(r.ok && r.linhas[0].motivo).toMatch(/valor/i)
  })
  it('valor 0 digitado é um dado válido', () => {
    const r = plano('campanha;data;valor\nGoogle Ads: Pesquisa;2026-12-01;0')
    expect(r.ok && r.linhas[0]).toMatchObject({ status: 'ok', valor: 0 })
  })
  it('valor negativo, texto no valor e data impossível são erros', () => {
    const r = plano('campanha;data;valor\nGoogle Ads: Pesquisa;2026-12-01;-5\nGoogle Ads: Pesquisa;2026-12-01;abc\nGoogle Ads: Pesquisa;2026-02-31;10')
    expect(r.ok && r.linhas.map(l => l.status)).toEqual(['erro', 'erro', 'erro'])
  })
  it('campanha inexistente é erro (não cria campanha sozinha)', () => {
    const r = plano('campanha;data;valor\nInventada;2026-12-01;10')
    expect(r.ok && r.linhas[0]).toMatchObject({ status: 'erro' })
    expect(r.ok && r.linhas[0].motivo).toMatch(/campanha/i)
  })
  it('duplicata de lançamento já existente é marcada e não será gravada de novo', () => {
    const r = plano('campanha;data;valor\nGoogle Ads: Pesquisa;2026-12-01;10', [{ campanha_id: 'c2', data: '2026-12-01', valor: 10 }])
    expect(r.ok && r.linhas[0].status).toBe('duplicada')
  })
  it('linha repetida dentro do próprio arquivo: a segunda é duplicada', () => {
    const r = plano('campanha;data;valor\nGoogle Ads: Pesquisa;2026-12-01;10\nGoogle Ads: Pesquisa;2026-12-01;10')
    expect(r.ok && r.linhas.map(l => l.status)).toEqual(['ok', 'duplicada'])
  })
  it('resumo conta ok, duplicadas e erros e soma só o que será gravado', () => {
    const r = plano('campanha;data;valor\nGoogle Ads: Pesquisa;2026-12-01;10\nGoogle Ads: Pesquisa;2026-12-02;20\nInventada;2026-12-01;5\nGoogle Ads: Pesquisa;2026-12-02;20')
    expect(r.ok && r.resumo).toEqual({ ok: 2, duplicadas: 1, erros: 1, totalAGravar: 30 })
  })
  it('cabeçalho sem as colunas obrigatórias → recusa o arquivo todo', () => {
    const r = plano('nome;quando;quanto\nx;y;z')
    expect(r.ok).toBe(false)
    expect(!r.ok && r.erro).toMatch(/campanha.*data.*valor/i)
  })
  it('arquivo grande demais é recusado', () => {
    const linhas = Array.from({ length: 5002 }, () => 'Google Ads: Pesquisa;2026-12-01;1').join('\n')
    expect(plano('campanha;data;valor\n' + linhas).ok).toBe(false)
  })
  it('arquivo só com cabeçalho → nada a importar', () => {
    expect(plano('campanha;data;valor').ok).toBe(false)
  })
})
