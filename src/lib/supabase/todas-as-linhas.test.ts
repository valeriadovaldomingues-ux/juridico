import { describe, expect, it } from 'vitest'
import { todasAsLinhas } from './todas-as-linhas'

// Como o Supabase: cada pedido devolve no máximo 1.000 linhas do intervalo.
const banco = (total: number) => {
  const linhas = Array.from({ length: total }, (_, i) => i)
  return (de: number, ate: number) => Promise.resolve({ data: linhas.slice(de, Math.min(ate + 1, de + 1000)), error: null })
}

describe('todasAsLinhas', () => {
  it('traz tudo quando passa de 1.000, sem repetir', async () => {
    const r = await todasAsLinhas(banco(5581))
    expect(r).toHaveLength(5581)
    expect(new Set(r).size).toBe(5581)
  })
  it('funciona com total vazio e múltiplo exato de 1.000', async () => {
    expect(await todasAsLinhas(banco(0))).toHaveLength(0)
    expect(await todasAsLinhas(banco(2000))).toHaveLength(2000)
  })
  it('erro não vira relatório incompleto: lança', async () => {
    await expect(todasAsLinhas(() => Promise.resolve({ data: null, error: { message: 'falhou' } }))).rejects.toThrow('falhou')
  })
})
