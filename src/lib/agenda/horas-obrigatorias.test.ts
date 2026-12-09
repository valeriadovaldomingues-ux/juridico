import { describe, expect, it } from 'vitest'
import { TIPOS_QUE_EXIGEM_HORAS, exigeHoras, faltaLancarHoras, lancamentoDoItem, lerMinutos } from './horas-obrigatorias'

describe('regra: reunião, atendimento e ligação exigem horas', () => {
  it('lista os tipos que exigem tempo (inclui consultoria, como já vale no Claude)', () => {
    expect([...TIPOS_QUE_EXIGEM_HORAS].sort()).toEqual(['atendimento', 'consultoria', 'ligacao', 'reuniao'])
  })

  it('exigeHoras só vale para esses tipos', () => {
    for (const t of ['reuniao', 'atendimento', 'ligacao', 'consultoria']) expect(exigeHoras(t)).toBe(true)
    for (const t of ['tarefa', 'prazo', 'audiencia', 'compromisso_particular', 'viagem', '']) expect(exigeHoras(t)).toBe(false)
  })

  describe('lerMinutos', () => {
    it.each([
      ['90', 90], ['45', 45], ['1h', 60], ['1h30', 90], ['1:30', 90], ['2h 15', 135], ['30min', 30], ['  20 ', 20], ['1,5h', 90],
    ])('%s → %s minutos', (texto, minutos) => expect(lerMinutos(texto)).toBe(minutos))

    it.each(['', '   ', 'abc', '0', '-5', '0h', '1h99', '25h', '9999'])('"%s" não vale', texto => expect(lerMinutos(texto)).toBeNull())
  })

  describe('faltaLancarHoras (aviso vermelho em itens que já existem)', () => {
    it('reunião sem nenhum lançamento: falta', () => expect(faltaLancarHoras({ tipo: 'reuniao', status: 'concluido', time_entries: [] })).toBe(true))
    it('sem a lista carregada também conta como falta', () => expect(faltaLancarHoras({ tipo: 'atendimento', status: 'pendente' })).toBe(true))
    it('com lançamento: ok', () => expect(faltaLancarHoras({ tipo: 'ligacao', status: 'concluido', time_entries: [{ id: 'x' }] })).toBe(false))
    it('tarefa nunca exige', () => expect(faltaLancarHoras({ tipo: 'tarefa', status: 'pendente', time_entries: [] })).toBe(false))
    it('cancelado não exige', () => expect(faltaLancarHoras({ tipo: 'reuniao', status: 'cancelado', time_entries: [] })).toBe(false))
  })

  describe('lancamentoDoItem', () => {
    const item = { id: 'a1', titulo: 'Reunião com a Confiar', data_inicio: '2026-12-10', hora_inicio: '14:30:00', cliente_id: 'c1', processo_id: null }
    it('monta o lançamento com duração manual, ligado ao cliente e ao item', () => {
      const d = lancamentoDoItem(item, 45)
      expect(d).toMatchObject({ agenda_item_id: 'a1', cliente_id: 'c1', processo_id: null, usa_duracao_manual: true, duracao_manual_minutos: 45, descricao_atividade: 'Reunião com a Confiar', cobravel: true })
      expect(new Date(d.inicio_em).getTime()).toBe(new Date('2026-12-10T14:30:00').getTime())
    })
    it('sem hora marcada usa 09:00', () => {
      const d = lancamentoDoItem({ ...item, hora_inicio: null }, 30)
      expect(new Date(d.inicio_em).getTime()).toBe(new Date('2026-12-10T09:00:00').getTime())
    })
  })
})
