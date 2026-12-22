import { describe, expect, it } from 'vitest'
import {
  andamentoTipoPermitidoParaRole,
  ANDAMENTO_ORIGEM_LABELS,
  ANDAMENTO_TIPO_LABELS,
  buildAndamentosAuroraContext,
  formatarDataAndamento,
  textoDoAndamento,
  normalizeAndamentoOrigem,
  normalizeAndamentoTipo,
  podeEditarAndamento,
  podeExcluirAndamento,
} from './andamentos'

describe('andamentos helpers', () => {
  it('normaliza tipo e origem', () => {
    expect(normalizeAndamentoTipo('DECISAO')).toBe('decisao')
    expect(normalizeAndamentoTipo('inexistente')).toBe('outro')
    expect(normalizeAndamentoOrigem('PUBLICACAO')).toBe('publicacao')
    expect(normalizeAndamentoOrigem('inexistente')).toBe('manual')
  })

  it('mantém labels consistentes', () => {
    expect(ANDAMENTO_TIPO_LABELS.decisao).toBe('Decisão')
    expect(ANDAMENTO_ORIGEM_LABELS.aurora).toBe('Aurora')
  })

  it('gera contexto textual para a Aurora sem expor estrutura sensível', () => {
    const contexto = buildAndamentosAuroraContext([
      {
        id: 'a1',
        processo_id: 'p1',
        data_andamento: '2026-06-01T10:15:00Z',
        tipo: 'decisao',
        titulo: 'Sentença publicada',
        descricao: 'Decisão favorável.',
        origem: 'tribunal',
        responsavel_id: 'u1',
        criado_por: 'u2',
        created_at: '2026-06-01T10:15:00Z',
        updated_at: '2026-06-01T10:15:00Z',
        responsavel: { id: 'u1', nome: 'Responsável', email: 'resp@x.com', role: 'advogado', ativo: true, created_at: '2026-01-01T00:00:00Z' },
        criado_por_profile: { id: 'u2', nome: 'Criador', email: 'cr@x.com', role: 'socio', ativo: true, created_at: '2026-01-01T00:00:00Z' },
      },
    ])

    expect(contexto).toContain('Andamentos do processo:')
    expect(contexto).toContain('Sentença publicada')
    expect(contexto).toContain('Origem: Tribunal')
    expect(contexto).toContain('A análise profunda de conteúdo ainda será implementada em fase posterior.')
  })
})

describe('podeEditarAndamento', () => {
  it('sócio, advogado, gerente e estagiário editam qualquer andamento (estagiário liberado em 17/11/2026)', () => {
    for (const role of ['socio', 'advogado', 'gerente', 'estagiario'] as const) {
      expect(podeEditarAndamento(role, { tipo: 'decisao' })).toBe(true)
      expect(podeEditarAndamento(role, { tipo: 'observacao' }, 'decisao')).toBe(true)
    }
  })
  it('administrativo e demais papéis não editam (nesta liberação)', () => {
    for (const role of ['administrativo', 'comercial', 'cliente'] as const) {
      expect(podeEditarAndamento(role, { tipo: 'observacao' })).toBe(false)
    }
  })
})

describe('podeExcluirAndamento', () => {
  it('quem edita também exclui (o erro tem que poder sair dos relatórios)', () => {
    for (const role of ['socio', 'advogado', 'gerente', 'estagiario'] as const) expect(podeExcluirAndamento(role, false)).toBe(true)
    for (const role of ['administrativo', 'comercial', 'cliente'] as const) expect(podeExcluirAndamento(role, false)).toBe(false)
  })
  it('com ata de audiência, só o sócio', () => {
    expect(podeExcluirAndamento('socio', true)).toBe(true)
    for (const role of ['advogado', 'gerente', 'estagiario'] as const) expect(podeExcluirAndamento(role, true)).toBe(false)
  })
})

describe('andamentoTipoPermitidoParaRole', () => {
  it('estagiário lança qualquer tipo de andamento (liberado em 03/12/2026)', () => {
    for (const tipo of ['observacao', 'decisao', 'outro'] as const) {
      expect(andamentoTipoPermitidoParaRole('estagiario', tipo)).toBe(true)
    }
  })
  it('comercial e cliente continuam sem lançar', () => {
    for (const role of ['comercial', 'cliente'] as const) {
      expect(andamentoTipoPermitidoParaRole(role, 'observacao')).toBe(false)
    }
  })
})

describe('exibição de andamentos importados do EasyJur', () => {
  it('andamento importado guarda só o dia (meia-noite UTC): mostra o dia certo, sem hora', () => {
    expect(formatarDataAndamento({ data_andamento: '2026-03-10T00:00:00+00:00', origem: 'importacao' })).toBe('10/03/2026')
  })

  it('andamento lançado pela equipe mostra data e hora no horário de Brasília', () => {
    expect(formatarDataAndamento({ data_andamento: '2026-06-01T13:15:00Z', origem: 'manual' })).toBe('01/06/2026 10:15')
  })

  it('texto do EasyJur com entidade HTML é mostrado legível; texto comum fica igual', () => {
    expect(textoDoAndamento('N&AtildeO houve &sect 4&ordm', 'importacao')).toBe('NÃO houve § 4º')
    expect(textoDoAndamento('Texto normal & simples', 'importacao')).toBe('Texto normal & simples')
    expect(textoDoAndamento('digitado &sect 4', 'manual')).toBe('digitado &sect 4')
    expect(textoDoAndamento(null)).toBe('')
  })

  it('rótulo da origem importação', () => {
    expect(ANDAMENTO_ORIGEM_LABELS.importacao).toBe('Importação')
  })
})
