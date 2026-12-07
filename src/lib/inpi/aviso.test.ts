import { describe, expect, it, vi } from 'vitest'
import { bancoFalso } from '@/lib/kanban/testing/banco'
import { avisarMovimentacaoInpi } from './aviso'

const cenario = () => bancoFalso({
  kanban_tasks: [],
  trello_list_mappings: [{ trello_list_id: 'L1', trello_list_name: 'PLANILHA SEMANAL', posicao: 5 }],
  profiles: [
    { id: '7159f826-7d0a-459a-a847-a0fed678d922', email: 'sidiney@escritorio.test', ativo: true },
    { id: '2027c26e-a4fa-4195-99b4-992550163024', email: 'cristiano@escritorio.test', ativo: true },
  ],
}, { kanban_tasks: ['origem,origem_id'] })

const ENTRADA = {
  processo: { numero_processo: '913318566', titulo: 'ACME', cliente: { nome: 'Cliente Teste' } },
  movimentacao: { descricao: 'Concessão de registro', rpi_data: '2026-09-22', codigo_despacho: 'IPAS158', origem: 'rpi_auto' as const },
}

describe('aviso de movimentação do INPI', () => {
  it('cria o cartão na PLANILHA SEMANAL do Kanban e avisa os dois por e-mail', async () => {
    const f = cenario()
    const email = vi.fn(async () => ({}))
    await avisarMovimentacaoInpi(f.db, ENTRADA, { email })
    expect(f.tabelas.kanban_tasks[0]).toMatchObject({
      titulo: 'INPI · ACME (nº 913318566)', trello_list_id: 'L1', trello_list_nome: 'PLANILHA SEMANAL',
      status: 'a_fazer', origem: 'automacao', arquivado: false,
    })
    expect(f.tabelas.kanban_tasks[0].descricao).toContain('Cliente: Cliente Teste')
    expect(email).toHaveBeenCalledWith(expect.objectContaining({ to: ['sidiney@escritorio.test', 'cristiano@escritorio.test'] }))
  })

  it('a mesma movimentação não gera segundo cartão nem segundo e-mail', async () => {
    const f = cenario()
    const email = vi.fn(async () => ({}))
    await avisarMovimentacaoInpi(f.db, ENTRADA, { email })
    await avisarMovimentacaoInpi(f.db, ENTRADA, { email })
    expect(f.tabelas.kanban_tasks).toHaveLength(1)
    expect(email).toHaveBeenCalledTimes(1)
  })

  it('falha no e-mail não derruba o registro', async () => {
    const f = cenario()
    await expect(avisarMovimentacaoInpi(f.db, ENTRADA, { email: async () => { throw new Error('SMTP') } })).resolves.toBeUndefined()
    expect(f.tabelas.kanban_tasks).toHaveLength(1)
  })
})
