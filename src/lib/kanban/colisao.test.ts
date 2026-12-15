import { describe, expect, it } from 'vitest'
import { sobOPonteiro } from './colisao'

type Caixa = { id: string; left: number; top: number; width: number; height: number }

// Monta os argumentos mínimos que o dnd-kit entrega à detecção de colisão.
function args(caixas: Caixa[], ponteiro: { x: number; y: number }, ativo: Caixa) {
  const droppableRects = new Map(caixas.map(c => [c.id, { ...c, right: c.left + c.width, bottom: c.top + c.height }]))
  return {
    active: { id: ativo.id },
    collisionRect: { ...ativo, right: ativo.left + ativo.width, bottom: ativo.top + ativo.height },
    droppableRects,
    droppableContainers: caixas.map(c => ({ id: c.id, disabled: false, node: { current: null }, rect: { current: null }, data: { current: {} } })),
    pointerCoordinates: ponteiro,
  } as unknown as Parameters<typeof sobOPonteiro>[0]
}

const ids = (r: Array<{ id: unknown }>) => r.map(c => String(c.id))

describe('sobOPonteiro (onde o cartão foi solto)', () => {
  // Coluna A Fazer longa (cartões de 210px de altura empilhados), colunas vizinhas altas e vazias — como no "Meu quadro".
  const colunas: Caixa[] = [
    { id: 'personal::a_fazer', left: 224, top: 500, width: 250, height: 5000 },
    { id: 'personal::fazendo', left: 490, top: 500, width: 250, height: 5000 },
    { id: 'personal::com_pendencia', left: 757, top: 500, width: 250, height: 5000 },
  ]
  const cartoes: Caixa[] = [
    { id: 'c1', left: 230, top: 510, width: 237, height: 207 },
    { id: 'c2', left: 230, top: 730, width: 237, height: 207 },
  ]

  it('solto numa coluna vazia, vale a coluna debaixo do ponteiro (e não um cartão da coluna de origem)', () => {
    const ativo = { id: 'c1', left: 500, top: 520, width: 237, height: 207 }
    const r = sobOPonteiro(args([...colunas, ...cartoes], { x: 610, y: 560 }, ativo))
    expect(ids(r)).toEqual(['personal::fazendo'])
  })

  it('solto sobre um cartão, vale o cartão (a coluna dele é o destino)', () => {
    const ativo = { id: 'c1', left: 100, top: 700, width: 237, height: 207 }
    const r = sobOPonteiro(args([...colunas, ...cartoes], { x: 300, y: 800 }, ativo))
    expect(ids(r)).toEqual(['c2'])
  })

  it('solto fora de qualquer coluna, não há destino', () => {
    const ativo = { id: 'c1', left: 5, top: 5, width: 237, height: 207 }
    const r = sobOPonteiro(args([...colunas, ...cartoes], { x: 100, y: 100 }, ativo))
    expect(r).toEqual([])
  })

  it('solto na faixa de destinos (fixa na tela), vale a faixa mesmo com um cartão ou coluna por trás dela', () => {
    const faixa: Caixa[] = [{ id: '__list__civel::faixa', left: 300, top: 760, width: 140, height: 36 }]
    const ativo = { id: 'c1', left: 280, top: 740, width: 237, height: 207 }
    const r = sobOPonteiro(args([...colunas, ...cartoes, ...faixa], { x: 330, y: 775 }, ativo))
    expect(ids(r)).toEqual(['__list__civel::faixa'])
  })
})
