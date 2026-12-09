import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import QuadroColuna from './QuadroColuna'
import type { KanbanTask } from '@/types/kanban'

const card = (id: string, titulo: string) =>
  ({ id, titulo, status: 'a_fazer', prioridade: 'media', ordem: 0, created_at: '2026-12-01', responsavel_id: 'p1' }) as KanbanTask

const tasks = [card('a', 'Prazo do Alessandro'), card('b', 'Prazo da Maria')]

const coluna = (selecao?: React.ComponentProps<typeof QuadroColuna>['selecao']) =>
  renderToStaticMarkup(
    <QuadroColuna
      id="p1" nome="Tuane" cor="#145A5B" tasks={tasks} colorMap={{}}
      onEdit={() => {}} onDelete={() => {}} onArchive={() => {}} onStatusChange={() => {}}
      ordenacao="manual" onOrdenar={() => {}} selecao={selecao}
    />,
  )

const comSelecao = (marcados: string[]) => ({ marcados: new Set(marcados), onAlternar: () => {}, onAlternarColuna: () => {} })

describe('coluna do Kanban no modo "selecionar cartões"', () => {
  it('fora do modo, não mostra caixinhas', () => {
    const html = coluna()
    expect(html).not.toContain('type="checkbox"')
    expect(html).not.toContain('Marcar todos desta coluna')
  })

  it('no modo, cada cartão ganha uma caixinha e a coluna oferece marcar todos', () => {
    const html = coluna(comSelecao([]))
    expect(html).toContain('Marcar todos desta coluna (2)')
    expect(html).toContain('Selecionar o cartão Prazo do Alessandro')
    expect(html).toContain('Selecionar o cartão Prazo da Maria')
  })

  it('com todos marcados, a coluna oferece desmarcar', () => {
    expect(coluna(comSelecao(['a', 'b']))).toContain('Desmarcar todos desta coluna')
  })
})
