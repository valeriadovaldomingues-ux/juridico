import { lerValorBR } from './formato'

// ─────────────────────────────────────────────────────────────────────────────
// Marketing — importação de gastos por CSV (Fase 3). Nada é gravado aqui: este módulo
// só LÊ e PLANEJA. A tela mostra a simulação (ok / duplicada / erro) e só grava depois
// da confirmação. Valor vazio é erro, nunca zero. Campanha inexistente é erro (não cria).
// ─────────────────────────────────────────────────────────────────────────────

const LIMITE_LINHAS = 5000

export function lerCsv(texto: string): string[][] {
  const t = texto.replace(/^﻿/, '')
  const primeira = t.split(/\r?\n/, 1)[0] ?? ''
  const cont = (c: string) => primeira.split(c).length - 1
  const sep = cont(';') >= cont(',') && cont(';') >= cont('\t') ? ';' : cont(',') >= cont('\t') ? ',' : '\t'

  const linhas: string[][] = []
  let linha: string[] = []
  let campo = ''
  let aspas = false
  for (let i = 0; i < t.length; i++) {
    const ch = t[i]
    if (aspas) {
      if (ch === '"') { if (t[i + 1] === '"') { campo += '"'; i++ } else aspas = false } else campo += ch
    } else if (ch === '"') aspas = true
    else if (ch === sep) { linha.push(campo); campo = '' }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && t[i + 1] === '\n') i++
      linha.push(campo); linhas.push(linha); linha = []; campo = ''
    } else campo += ch
  }
  if (campo !== '' || linha.length > 0) { linha.push(campo); linhas.push(linha) }
  return linhas.filter(l => l.some(c => c.trim() !== ''))
}

const normalizar = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[—–]/g, '-').replace(/\s+/g, ' ').trim().toLowerCase()
const normalizarCabecalho = (s: string) => normalizar(s).replace(/ /g, '_')

const ALIAS = {
  campanha: ['campanha', 'nome_da_campanha', 'campaign'],
  data: ['data', 'dia', 'date'],
  valor: ['valor', 'valor_investido', 'investimento', 'gasto', 'custo', 'cost', 'spend'],
}

function dataISO(s: string): string | null {
  const t = s.trim()
  let iso: string | null = null
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) iso = t
  else {
    const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(t)
    if (m) iso = `${m[3]}-${m[2]}-${m[1]}`
  }
  if (!iso) return null
  const d = new Date(`${iso}T00:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso ? iso : null
}

export type LinhaPlanejada = {
  numero: number
  campanha: string
  data: string | null
  valor: number | null
  status: 'ok' | 'duplicada' | 'erro'
  motivo?: string
  campanha_id?: string
}

export type PlanoImportacao =
  | { ok: false; erro: string }
  | { ok: true; linhas: LinhaPlanejada[]; resumo: { ok: number; duplicadas: number; erros: number; totalAGravar: number } }

export function planejarImportacao(
  texto: string,
  campanhas: Array<{ id: string; nome: string }>,
  existentes: Array<{ campanha_id: string; data: string; valor: number }>,
): PlanoImportacao {
  const linhas = lerCsv(texto)
  if (linhas.length === 0) return { ok: false, erro: 'O arquivo está vazio.' }
  const cab = linhas[0].map(normalizarCabecalho)
  const idx = (chave: keyof typeof ALIAS) => cab.findIndex(c => ALIAS[chave].includes(c))
  const [iCamp, iData, iValor] = [idx('campanha'), idx('data'), idx('valor')]
  if (iCamp < 0 || iData < 0 || iValor < 0) return { ok: false, erro: 'O arquivo precisa ter as colunas: campanha, data e valor (ou valor_investido).' }
  const dados = linhas.slice(1)
  if (dados.length === 0) return { ok: false, erro: 'O arquivo tem só o cabeçalho; não há nada para importar.' }
  if (dados.length > LIMITE_LINHAS) return { ok: false, erro: `O arquivo tem mais de ${LIMITE_LINHAS} linhas; divida em partes menores.` }

  const porNome = new Map<string, string[]>()
  for (const c of campanhas) porNome.set(normalizar(c.nome), [...(porNome.get(normalizar(c.nome)) ?? []), c.id])
  const chave = (campId: string, data: string, valor: number) => `${campId}|${data}|${valor.toFixed(2)}`
  const vistos = new Set(existentes.map(e => chave(e.campanha_id, e.data, e.valor)))

  const resultado: LinhaPlanejada[] = dados.map((cels, i) => {
    const numero = i + 2
    const nome = (cels[iCamp] ?? '').trim()
    const base = { numero, campanha: nome, data: null as string | null, valor: null as number | null }
    const erro = (motivo: string): LinhaPlanejada => ({ ...base, status: 'erro', motivo })

    const ids = porNome.get(normalizar(nome))
    if (!ids || ids.length === 0) return erro('Campanha não encontrada. Cadastre a campanha antes de importar.')
    if (ids.length > 1) return erro('Há mais de uma campanha com esse nome; renomeie uma delas.')
    const data = dataISO(cels[iData] ?? '')
    if (!data) return erro('Data inválida (use AAAA-MM-DD ou DD/MM/AAAA).')
    const bruto = lerValorBR(cels[iValor] ?? '')
    if (bruto === null) return erro('Valor não informado (não será tratado como zero).')
    if (!Number.isFinite(bruto) || bruto < 0) return erro('Valor inválido (precisa ser um número de zero em diante).')
    const valor = Math.round(bruto * 100) / 100

    const k = chave(ids[0], data, valor)
    if (vistos.has(k)) return { ...base, data, valor, campanha_id: ids[0], status: 'duplicada', motivo: 'Já existe um lançamento igual (mesma campanha, data e valor).' }
    vistos.add(k)
    return { ...base, data, valor, campanha_id: ids[0], status: 'ok' }
  })

  const ok = resultado.filter(l => l.status === 'ok')
  return {
    ok: true,
    linhas: resultado,
    resumo: {
      ok: ok.length,
      duplicadas: resultado.filter(l => l.status === 'duplicada').length,
      erros: resultado.filter(l => l.status === 'erro').length,
      totalAGravar: Math.round(ok.reduce((a, l) => a + (l.valor ?? 0), 0) * 100) / 100,
    },
  }
}
