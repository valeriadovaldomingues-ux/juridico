import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import ResumoUnificacao from './ResumoUnificacao'
import type { Previa } from '@/lib/clientes/unificacao'

const previa: Previa = {
  fica: { id: 'f', nome: 'CDF LTDA', cpf_cnpj: '29.891.503/0001-86', criado_em: '2026-05-10T15:00:00Z' },
  sai: { id: 's', nome: 'CDF', cpf_cnpj: null, criado_em: '2026-12-09T15:00:00Z' },
  grupo: 'A', ja_tem: { consultorias: 1, agenda_time_entries: 1 }, transferir: { processos: 3, agenda_items: 2 },
  preencher: { telefone: '3133330000' }, divergencias: [{ campo: 'email', fica: 'a@x.com', sai: 'b@x.com' }],
  horas_faturadas: { quantidade: 0, valor: 0 }, bloqueios: [], avisos: ['Os nomes não são iguais: confira se é o mesmo cliente.'], codigo: 'c',
}
const tela = (p: Previa) => renderToStaticMarkup(<ResumoUnificacao previa={p} escolhas={{}} onEscolher={() => {}} />)

describe('resumo antes de unificar', () => {
  it('mostra, em português, o que passa, o que completa, o que diverge e os avisos', () => {
    const html = tela(previa)
    for (const texto of ['29.891.503/0001-86', 'sem CPF/CNPJ', 'Processos: 3', 'Compromissos da agenda: 2', 'Telefone', '3133330000',
      'a@x.com', 'b@x.com', 'Os nomes não são iguais', '09/12/2026']) expect(html).toContain(texto)
    expect(html).not.toContain('agenda_items')
  })

  it('soma o total que o cadastro que fica terá depois', () => {
    const depois = tela(previa).split('Depois de unificar')[1]
    for (const texto of ['Processos: 3', 'Consultorias: 1', 'Lançamentos de horas: 1', 'Compromissos da agenda: 2']) expect(depois).toContain(texto)
  })

  it('quando não pode unificar, diz o motivo e não pede escolhas', () => {
    const html = tela({ ...previa, bloqueios: ['CPF/CNPJ diferentes: não unificar.'] })
    expect(html).toContain('Não dá para unificar')
    expect(html).toContain('CPF/CNPJ diferentes')
    expect(html).not.toContain('type="radio"')
  })
})
