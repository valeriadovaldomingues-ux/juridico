/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unused-vars -- banco em memória só para o teste */
import { describe, expect, it, vi } from 'vitest'
import { executarPasso, type OpcoesRotina } from './rotina'
import type { Destino } from './destino'

// Banco em memória só com o que a rotina usa (select/insert/update/upsert/delete encadeáveis).
function bancoFake() {
  const t: Record<string, Array<Record<string, any>>> = { planilha_semanal_execucoes: [], planilha_semanal_publicacoes: [] }
  let seq = 0
  const from = (nome: string) => {
    const linhas = (t[nome] ??= [])
    const filtros: Array<(r: any) => boolean> = []
    let op: 'select' | 'insert' | 'update' | 'delete' | 'upsert' = 'select'
    let payload: any
    let conflito = ''
    const q: any = {
      select: () => q,
      eq: (c: string, v: unknown) => { filtros.push(r => r[c] === v); return q },
      or: (expr: string) => {   // só o formato usado pela trava: trava_ate.is.null,trava_ate.lt.<iso>
        const lim = expr.split('trava_ate.lt.')[1]
        filtros.push(r => !r.trava_ate || r.trava_ate < lim); return q
      },
      order: () => q, limit: () => q,
      insert: (p: any) => { op = 'insert'; payload = p; return q },
      update: (p: any) => { op = 'update'; payload = p; return q },
      upsert: (p: any, o: any) => { op = 'upsert'; payload = p; conflito = o.onConflict; return q },
      delete: () => { op = 'delete'; return q },
      maybeSingle: async () => ({ data: executar()[0] ?? null }),
      single: async () => ({ data: executar()[0] ?? null, error: null }),
      then: (res: any, rej: any) => Promise.resolve(executarComErro()).then(res, rej),
    }
    const casa = () => linhas.filter(r => filtros.every(f => f(r)))
    function executar() {
      if (op === 'insert') { const n = { id: `id${++seq}`, trava_ate: null, ...payload }; linhas.push(n); return [n] }
      if (op === 'upsert') { for (const p of payload) { const i = linhas.findIndex(r => r[conflito] === p[conflito]); if (i >= 0) linhas[i] = { ...linhas[i], ...p }; else linhas.push({ ...p }) } return payload }
      if (op === 'update') { const alvo = casa(); alvo.forEach(r => Object.assign(r, payload)); return alvo }
      if (op === 'delete') { const alvo = casa(); alvo.forEach(r => linhas.splice(linhas.indexOf(r), 1)); return alvo }
      return casa()
    }
    function executarComErro() { return { data: executar(), error: null } }
    return q
  }
  return { db: { from } as any, t }
}

const CNJ_A = '5001234-56.2026.8.13.0024'
const CNJ_B = '0012345-67.2025.5.03.0001'
const CNJ_C = '1000001-11.2026.8.13.0001'
const pub = (id: string, data: string) => ({ id, data, tipo: 'Intimação', orgao: '1ª Vara', tribunal: 'TJMG', link: `https://x/${id}` })

function destinoFake(existentes: Array<{ descricao: string; referencia: string }> = []) {
  const criados: Array<{ titulo: string; marcador: string; comentario: string }> = []
  const d: Destino = {
    nome: 'pedv',
    historico: async () => ({ porCnj: new Map(), avisos: [], completo: true }),
    existentes: async () => [...existentes, ...criados.map((c, i) => ({ descricao: c.marcador, referencia: `card${i}` }))],
    criar: vi.fn(async r => { criados.push(r); return { referencia: `card${criados.length}` } }),
  }
  return { d, criados }
}

const base = (extra: Partial<OpcoesRotina> = {}): OpcoesRotina => ({
  modo: 'real', dataLista: '2026-12-07', agora: new Date('2026-12-07T11:00:00Z'), dormir: async () => {}, intervaloMs: 0,
  lerProcessos: async () => ({ processos: [CNJ_A, CNJ_B, CNJ_C], faltando: [] }), ...extra,
})

const consultaPadrao = async (cnj: string) => ({
  publicacoes: cnj === CNJ_A ? [pub('djen:1', '2026-12-01'), pub('djen:2', '2026-12-03'), pub('djen:old', '2026-11-10')] : cnj === CNJ_B ? [pub('djen:3', '2026-12-02')] : [],
  erro: null, tentativas: 1,
})

describe('executarPasso', () => {
  it('simulação não escreve nos cartões nem marca publicações, mas mostra o que faria', async () => {
    const { db, t } = bancoFake(); const { d, criados } = destinoFake()
    const r = await executarPasso(db, base({ modo: 'simulacao', destino: d, consultar: consultaPadrao }))
    expect(r.status).toBe('concluida'); expect(criados).toHaveLength(0)
    expect(t.planilha_semanal_publicacoes).toHaveLength(0)
    expect(r.resumo!.registrosPrevistos).toBe(2)
    expect(r.resumo!.previstos!.map(p => p.cnj).sort()).toEqual([CNJ_B, CNJ_A].sort())
    expect(r.resumo!.marcoInicial).toBe(1)
  })

  it('real: um registro por processo (publicações agrupadas), marco inicial guardado, e segunda chamada não duplica', async () => {
    const { db, t } = bancoFake(); const { d, criados } = destinoFake()
    const r = await executarPasso(db, base({ destino: d, consultar: consultaPadrao }))
    expect(r.status).toBe('concluida'); expect(criados).toHaveLength(2)
    const a = criados.find(c => c.titulo.includes(CNJ_A))!
    expect(a.comentario).toContain('Publicação 2')
    expect(t.planilha_semanal_publicacoes.filter(p => p.situacao === 'tratada').map(p => p.publicacao_id).sort()).toEqual(['djen:1', 'djen:2', 'djen:3'])
    expect(t.planilha_semanal_publicacoes.find(p => p.publicacao_id === 'djen:old')!.situacao).toBe('marco_inicial')
    const de_novo = await executarPasso(db, base({ destino: d, consultar: consultaPadrao }))
    expect(de_novo.status).toBe('concluida'); expect(criados).toHaveLength(2)
  })

  it('pede o histórico desde a publicação mais antiga e, se ele vier incompleto, não afirma "não localizado"', async () => {
    const { db } = bancoFake(); const { d, criados } = destinoFake()
    const historico = vi.fn(async () => ({ porCnj: new Map(), avisos: ['Arquivados do Trello não lidos'], completo: false }))
    const r = await executarPasso(db, base({ destino: { ...d, historico }, consultar: consultaPadrao }))
    expect(historico).toHaveBeenCalledWith(expect.arrayContaining([CNJ_A, CNJ_B]), '2026-12-01')
    expect(r.resumo!.avisos).toContain('Arquivados do Trello não lidos')
    expect(criados.every(c => c.titulo.startsWith('❔'))).toBe(true)
  })

  it('semana seguinte: publicação já tratada não repete; publicação nova do mesmo processo gera novo registro', async () => {
    const { db } = bancoFake(); const { d, criados } = destinoFake()
    await executarPasso(db, base({ destino: d, consultar: consultaPadrao }))
    const r = await executarPasso(db, base({ dataLista: '2026-12-14', agora: new Date('2026-12-14T11:00:00Z'), destino: d,
      consultar: async cnj => ({ publicacoes: cnj === CNJ_A ? [pub('djen:2', '2026-12-03'), pub('djen:9', '2026-12-10')] : [], erro: null, tentativas: 1 }) }))
    expect(r.status).toBe('concluida'); expect(criados).toHaveLength(3)
    expect(criados[2].titulo).toContain(CNJ_A); expect(criados[2].comentario).toContain('https://x/djen:9'); expect(criados[2].comentario).not.toContain('https://x/djen:2')
    expect(criados[2].marcador).toBe('AUTOMACAO_PUBLICACOES=djen:9')
  })

  it('falha definitiva vira alerta de consulta inconclusiva (uma vez) e não vira "sem publicação"', async () => {
    const { db } = bancoFake(); const { d, criados } = destinoFake()
    const consultar = async (cnj: string) => cnj === CNJ_C ? { publicacoes: [], erro: 'DJEN respondeu HTTP 500', tentativas: 5 } : consultaPadrao(cnj)
    const r = await executarPasso(db, base({ destino: d, consultar }))
    expect(r.status).toBe('concluida'); expect(r.resumo!.falhasDefinitivas).toBe(1)
    const alerta = criados.find(c => c.titulo.startsWith('🚨 CONSULTA NÃO CONCLUÍDA'))!
    expect(alerta.titulo).toContain(CNJ_C); expect(alerta.comentario).toContain('inconclusiva')
    expect(criados).toHaveLength(3)
  })

  it('retoma só o que faltou quando a execução é interrompida por tempo', async () => {
    const { db } = bancoFake(); const { d } = destinoFake()
    const consultar = vi.fn(consultaPadrao)
    let primeira = true
    const interrompe = async (cnj: string, i: string, f: string, l: number) => {
      if (primeira && cnj === CNJ_C) return { publicacoes: [], erro: 'sem tempo', tentativas: 1, interrompida: true }
      return consultar(cnj)
    }
    const r1 = await executarPasso(db, base({ destino: d, consultar: interrompe, concorrencia: 1 }))
    expect(r1.continuar).toBe(true); expect(r1.progresso).toEqual({ total: 3, consultados: 2, pendentes: 1 })
    primeira = false; consultar.mockClear()
    const r2 = await executarPasso(db, base({ destino: d, consultar: interrompe, concorrencia: 1 }))
    expect(r2.status).toBe('concluida'); expect(consultar).toHaveBeenCalledTimes(1)
  })

  it('disjuntor: DJEN barrando tudo → pára, não cria 200 alertas, e deixa tudo pendente', async () => {
    const { db } = bancoFake(); const { d, criados } = destinoFake()
    const muitos = Array.from({ length: 20 }, (_, i) => `${String(1000000 + i)}-11.2026.8.13.0001`)
    const r = await executarPasso(db, base({ destino: d, lerProcessos: async () => ({ processos: muitos, faltando: [] }),
      consultar: async () => ({ publicacoes: [], erro: 'DJEN recusou (HTTP 403)', tentativas: 1, bloqueio: true }), concorrencia: 1 }))
    expect(r.status).toBe('bloqueada'); expect(r.ok).toBe(false)
    expect(criados).toHaveLength(1); expect(criados[0].titulo).toContain('INTERROMPIDA')
    const r2 = await executarPasso(db, base({ destino: d, lerProcessos: async () => ({ processos: muitos, faltando: [] }), consultar: async () => ({ publicacoes: [], erro: null, tentativas: 1 }) }))
    expect(r2.status).toBe('concluida')
  })

  it('lista faltando na agenda: erro claro, nada consultado nem criado', async () => {
    const { db } = bancoFake(); const { d, criados } = destinoFake(); const consultar = vi.fn(consultaPadrao)
    const r = await executarPasso(db, base({ destino: d, consultar, lerProcessos: async () => ({ processos: [CNJ_A], faltando: ['Analisar tramitação processos 3'] }) }))
    expect(r.ok).toBe(false); expect(r.erro).toContain('processos 3'); expect(consultar).not.toHaveBeenCalled(); expect(criados).toHaveLength(0)
  })

  it('não duplica quando já existe registro equivalente (rodada que caiu entre criar e anotar)', async () => {
    const { db } = bancoFake()
    const { d, criados } = destinoFake([{ descricao: 'AUTOMACAO_PUBLICACOES=djen:3', referencia: 'cartao-antigo' }])
    await executarPasso(db, base({ destino: d, consultar: consultaPadrao }))
    expect(criados.some(c => c.titulo.includes(CNJ_B))).toBe(false)
  })
})
