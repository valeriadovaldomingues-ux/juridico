import { describe, expect, it } from 'vitest'
import type { ProcessoRel, TrabalhoRel } from './dados'
import { resumoDoProcesso } from './resumo'

const AGORA = new Date('2026-12-11T12:00:00Z')
const item = (tipo: string, titulo: string, data: string | null): TrabalhoRel => ({
  tipo, titulo, data: data ? data.split('-').reverse().join('/') : null, dataIso: data, responsavel: null,
})
const base = (extra: Partial<ProcessoRel> = {}): ProcessoRel => ({
  id: 'p', numero: '1', titulo: 'T', area: 'civil', status: 'ativo', fase: 'Instrução', tribunal: null, vara: null, comarca: null, classe: null,
  valorCausa: null, distribuicao: null, advogado: null, cliente: null, qualificacaoDaPessoa: null, contrario: null, partes: [],
  andamentos: [{ data: '05/11/2026', tipo: 'Decisão', descricao: 'Sentença de procedência.' }],
  trabalho: { emAberto: [], concluidos: [] },
  ...extra,
})

describe('resumo da situação do processo', () => {
  it('diz o status, a fase, o último andamento com a idade dele e o que está em aberto', () => {
    const r = resumoDoProcesso(base({
      trabalho: { concluidos: [], emAberto: [item('Prazo', 'Contestar', '2026-12-01'), item('Audiência', 'Audiência de instrução', '2027-01-20'), item('Tarefa', 'Revisar minuta', null)] },
    }), AGORA)
    expect(r).toContain('Processo ativo, em fase Instrução.')
    expect(r).toContain('Último andamento em 05/11/2026 (Decisão), há 36 dias: Sentença de procedência.')
    expect(r).toContain('Em aberto: 3 itens, 1 com data vencida.')
    expect(r).toContain('Próximo compromisso: Audiência em 20/01/2027 — Audiência de instrução.')
  })

  it('sem andamento e sem nada em aberto, diz isso com todas as letras', () => {
    const r = resumoDoProcesso(base({ fase: null, status: 'arquivado', andamentos: [] }), AGORA)
    expect(r).toContain('Processo arquivado.')
    expect(r).toContain('Nenhum andamento registrado.')
    expect(r).toContain('Nada em aberto')
  })

  it('usa singular e corta andamento muito longo', () => {
    const r = resumoDoProcesso(base({
      andamentos: [{ data: '10/12/2026', tipo: 'Despacho', descricao: 'palavra '.repeat(200) }],
      trabalho: { concluidos: [], emAberto: [item('Tarefa', 'Única', '2026-12-30')] },
    }), AGORA)
    expect(r).toContain('há 1 dia:')
    expect(r).toContain('Em aberto: 1 item.')
    expect(r).toContain('…')
    expect(r.length).toBeLessThan(700)
  })
})
