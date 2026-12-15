import { describe, expect, it, vi } from 'vitest'
import { confirmarExclusao, mensagemExclusao } from './confirmar-exclusao'

describe('confirmação antes de excluir um card do Kanban', () => {
  it('pergunta com o título do card e avisa que não dá para desfazer', () => {
    const msg = mensagemExclusao('Prazo do Alessandro')
    expect(msg).toContain('Tem certeza que quer excluir')
    expect(msg).toContain('Prazo do Alessandro')
    expect(msg).toContain('Não dá para desfazer')
  })

  it('card sem título ainda gera uma pergunta legível', () => {
    expect(mensagemExclusao('   ')).toContain('este card')
  })

  it('título enorme não estoura a janela de confirmação', () => {
    const msg = mensagemExclusao('X'.repeat(500))
    expect(msg.length).toBeLessThan(300)
    expect(msg).toContain('…')
  })

  it('só exclui se a pessoa confirmar', () => {
    const sim = vi.fn(() => true)
    const nao = vi.fn(() => false)
    expect(confirmarExclusao('Card', sim)).toBe(true)
    expect(confirmarExclusao('Card', nao)).toBe(false)
    expect(sim).toHaveBeenCalledTimes(1)
  })

  it('sem janela de confirmação disponível (servidor) não exclui por engano', () => {
    expect(confirmarExclusao('Card', undefined)).toBe(false)
  })
})
