import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import KanbanCard from './KanbanCard'
import type { KanbanTask } from '@/types/kanban'

const cartao = (extra: Partial<KanbanTask> = {}) =>
  ({ id: 'a', titulo: 'Prazo do Alessandro', status: 'a_fazer', prioridade: 'media', ordem: 0, created_at: '2026-12-01', responsavel_id: 'p1', ...extra }) as KanbanTask

const html = (t: KanbanTask) =>
  renderToStaticMarkup(<KanbanCard task={t} userColor="#145A5B" onEdit={() => {}} onDelete={() => {}} />)

describe('etiquetas no cartão do Kanban', () => {
  it('mostra cada etiqueta com o nome e a cor da paleta', () => {
    const h = html(cartao({
      kanban_cartao_etiquetas: [
        { etiqueta: { id: 'e1', nome: 'Pendência do cliente', cor: 'laranja' } },
        { etiqueta: { id: 'e2', nome: 'Urgente', cor: 'vermelho' } },
      ],
    }))
    expect(h).toContain('Pendência do cliente')
    expect(h).toContain('Urgente')
    expect(h).toContain('bg-orange-500')
    expect(h).toContain('bg-red-500')
  })

  it('etiqueta sem nome aparece só como barrinha de cor', () => {
    const h = html(cartao({ kanban_cartao_etiquetas: [{ etiqueta: { id: 'e1', nome: '', cor: 'verde' } }] }))
    expect(h).toContain('bg-emerald-500')
    expect(h).toContain('h-2 w-9')
  })

  it('cartão sem etiquetas não ganha a faixa de etiquetas', () => {
    expect(html(cartao())).not.toContain('aria-label="Etiquetas"')
    expect(html(cartao({ kanban_cartao_etiquetas: [] }))).not.toContain('aria-label="Etiquetas"')
  })

  it('vínculo cuja etiqueta já não existe é ignorado (não quebra o cartão)', () => {
    const h = html(cartao({ kanban_cartao_etiquetas: [{ etiqueta: null }] }))
    expect(h).toContain('Prazo do Alessandro')
    expect(h).not.toContain('aria-label="Etiquetas"')
  })
})
