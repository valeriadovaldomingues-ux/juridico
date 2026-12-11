import { describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { bancoFalso } from './testing/banco'
import { concluirItemDaAgenda } from './agenda-do-cartao'

const banco = () => bancoFalso({
  agenda_items: [
    { id: 'a-pendente', status: 'pendente', titulo: 'Contestar' },
    { id: 'a-concluido', status: 'concluido', titulo: 'Já feito' },
    { id: 'a-cancelado', status: 'cancelado', titulo: 'Cancelado' },
  ],
})
const dbDe = (b: ReturnType<typeof bancoFalso>) => b.db as unknown as SupabaseClient
const status = (b: ReturnType<typeof bancoFalso>, id: string) => b.tabelas.agenda_items.find(r => r.id === id)?.status

describe('dar baixa no item da Agenda quando o cartão do Kanban é concluído', () => {
  it('item pendente passa a concluído', async () => {
    const b = banco()
    expect(await concluirItemDaAgenda(dbDe(b), 'a-pendente')).toBe(true)
    expect(status(b, 'a-pendente')).toBe('concluido')
  })

  it('não mexe no que já está concluído nem no que foi cancelado', async () => {
    const b = banco()
    expect(await concluirItemDaAgenda(dbDe(b), 'a-concluido')).toBe(false)
    expect(await concluirItemDaAgenda(dbDe(b), 'a-cancelado')).toBe(false)
    expect(status(b, 'a-cancelado')).toBe('cancelado')
  })

  it('cartão sem ligação com a Agenda não faz nada', async () => {
    const b = banco()
    expect(await concluirItemDaAgenda(dbDe(b), null)).toBe(false)
    expect(await concluirItemDaAgenda(dbDe(b), undefined)).toBe(false)
    expect(b.tabelas.agenda_items.map(r => r.status)).toEqual(['pendente', 'concluido', 'cancelado'])
  })

  it('só mexe no item ligado ao cartão, não nos outros pendentes', async () => {
    const b = banco()
    b.tabelas.agenda_items.push({ id: 'a-outro', status: 'pendente', titulo: 'Outro' })
    await concluirItemDaAgenda(dbDe(b), 'a-pendente')
    expect(status(b, 'a-outro')).toBe('pendente')
  })

  it('se o banco falhar, não derruba quem chamou e devolve false', async () => {
    const erro = vi.spyOn(console, 'error').mockImplementation(() => {})
    const quebrado = { from: () => { throw new Error('banco fora do ar') } } as unknown as SupabaseClient
    expect(await concluirItemDaAgenda(quebrado, 'a-pendente')).toBe(false)
    const comErro = { from: () => ({ update: () => ({ eq: () => ({ eq: () => ({ select: async () => ({ data: null, error: { message: 'rls' } }) }) }) }) }) } as unknown as SupabaseClient
    expect(await concluirItemDaAgenda(comErro, 'a-pendente')).toBe(false)
    erro.mockRestore()
  })
})
