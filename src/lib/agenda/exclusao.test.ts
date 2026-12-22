import { describe, expect, it } from 'vitest'
import { PAPEIS_EXCLUEM_AGENDA, mensagemConfirmacaoExclusao } from './exclusao'

describe('quem pode excluir item da agenda', () => {
  it('toda a equipe, incluindo estagiário e comercial', () => {
    expect([...PAPEIS_EXCLUEM_AGENDA].sort()).toEqual(
      ['administrativo', 'advogado', 'comercial', 'estagiario', 'gerente', 'socio'],
    )
  })

  it('nunca o cliente do portal', () => {
    expect(PAPEIS_EXCLUEM_AGENDA).not.toContain('cliente')
  })
})

describe('mensagem de confirmação da exclusão', () => {
  const item = { titulo: 'Audiência Fulano', data_inicio: '2026-12-22' }

  it('mostra o título e a data, para não apagar o item errado', () => {
    const msg = mensagemConfirmacaoExclusao(item)
    expect(msg).toContain('Audiência Fulano')
    expect(msg).toContain('22/12/2026')
    expect(msg).not.toContain('horas')
  })

  it('avisa que as horas lançadas no item são apagadas junto, com o total', () => {
    const msg = mensagemConfirmacaoExclusao({
      ...item,
      time_entries: [
        { duracao_calculada_minutos: 30, duracao_manual_minutos: null, usa_duracao_manual: false },
        { duracao_calculada_minutos: 5, duracao_manual_minutos: 45, usa_duracao_manual: true },
      ],
    })
    expect(msg).toContain('2 lançamentos de horas')
    expect(msg).toContain('1h 15')
    expect(msg).toContain('apagados junto')
  })

  it('avisa que o andamento do processo também sai, quando o lançamento veio de um', () => {
    expect(mensagemConfirmacaoExclusao({ ...item, andamento_id: 'and-1' })).toContain('andamento')
    expect(mensagemConfirmacaoExclusao({ ...item, andamento_id: null })).not.toContain('andamento')
  })

  it('usa o singular quando há um só lançamento', () => {
    const msg = mensagemConfirmacaoExclusao({
      ...item,
      time_entries: [{ duracao_calculada_minutos: 10, duracao_manual_minutos: null, usa_duracao_manual: false }],
    })
    expect(msg).toContain('1 lançamento de horas')
  })
})
