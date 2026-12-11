import { describe, expect, it } from 'vitest'
import { descricaoComMarca } from './marca'

const MARCA_DEBORA = '[registrado via Claude por Débora Brito]'

describe('descricaoComMarca — a marca "registrado via Claude" aparece uma vez só', () => {
  it('descrição nova sem marca: acrescenta a marca de quem editou', () => {
    expect(descricaoComMarca('Levar documentos.', null, 'Débora Brito')).toBe(`Levar documentos.\n\n${MARCA_DEBORA}`)
  })

  it('o Claude devolve o texto que leu, já com a marca: não duplica', () => {
    const lido = `Levar documentos.\n\n${MARCA_DEBORA}`
    expect(descricaoComMarca(lido, lido, 'Débora Brito')).toBe(lido)
  })

  it('editar de novo e de novo continua com uma marca só', () => {
    let d = descricaoComMarca('Texto 1', null, 'Débora Brito')
    for (const t of ['Texto 2', `${d}\n\nacréscimo`, 'Texto 3']) d = descricaoComMarca(t, d, 'Débora Brito')
    expect(d.match(/registrado via Claude/g)).toHaveLength(1)
  })

  it('marcas repetidas no texto que chegou viram uma só', () => {
    const sujo = `Texto.\n\n${MARCA_DEBORA}\n\n${MARCA_DEBORA}\n\n${MARCA_DEBORA}`
    expect(descricaoComMarca(sujo, sujo, 'Débora Brito')).toBe(`Texto.\n\n${MARCA_DEBORA}`)
  })

  it('compromisso criado por outra pessoa mantém a marca de quem criou', () => {
    const original = 'Prazo.\n\n[registrado via Claude por Tuane Miranda]'
    expect(descricaoComMarca('Prazo corrigido.', original, 'Débora Brito')).toBe('Prazo corrigido.\n\n[registrado via Claude por Tuane Miranda]')
  })

  it('a marca no meio do texto sai e vai para o fim', () => {
    expect(descricaoComMarca(`A ${MARCA_DEBORA} B`, null, 'Débora Brito')).toBe(`A  B\n\n${MARCA_DEBORA}`.replace('A  B', 'A B'))
  })

  it('só a marca (sem texto): devolve a marca sozinha', () => {
    expect(descricaoComMarca(MARCA_DEBORA, null, 'Débora Brito')).toBe(MARCA_DEBORA)
  })
})
