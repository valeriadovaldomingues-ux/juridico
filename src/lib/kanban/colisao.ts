import { pointerWithin, type CollisionDetection } from '@dnd-kit/core'

/**
 * Onde o cartão foi solto, nos dois quadros: vale o que está EXATAMENTE sob o ponteiro (o cartão, ou senão a coluna).
 * O critério por "cantos mais próximos" jogava o cartão para a coluna errada (ou de volta para a de origem) quando a
 * de destino era curta ou estava vazia e a de origem tinha muitos cartões.
 */
export const sobOPonteiro: CollisionDetection = args => {
  const alvos = pointerWithin(args)
  // A faixa de destinos fica fixa na tela, por cima do quadro: se o ponteiro está nela, é ela o destino.
  const faixa = alvos.filter(a => String(a.id).endsWith('::faixa'))
  if (faixa.length) return faixa
  const cartoes = alvos.filter(a => !String(a.id).includes('::'))
  return cartoes.length ? cartoes : alvos
}
