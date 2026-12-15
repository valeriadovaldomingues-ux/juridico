// Marketing — exportação CSV para Excel em português (BOM UTF-8, separador ";", vírgula decimal).
// "Não informado" (null) sai VAZIO, nunca 0. Texto que começaria com = + - @ é neutralizado
// para a planilha não executar fórmula (CSV injection); números negativos ficam como estão.

export type Coluna<T> = { titulo: string; valor: (linha: T) => string | number | boolean | null | undefined }

function celula(v: string | number | boolean | null | undefined): string {
  if (v === null || v === undefined) return ''
  if (typeof v === 'number') return Number.isFinite(v) ? String(v).replace('.', ',') : ''
  let s = String(v)
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`
  return /[;"\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export function paraCsv<T>(colunas: Array<Coluna<T>>, linhas: T[]): string {
  const cabecalho = colunas.map(c => celula(c.titulo)).join(';')
  const corpo = linhas.map(l => colunas.map(c => celula(c.valor(l))).join(';'))
  return `﻿${[cabecalho, ...corpo].join('\r\n')}`
}
