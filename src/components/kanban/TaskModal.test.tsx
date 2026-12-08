import { describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import TaskModal from './TaskModal'

vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({}) }))

const novoCartao = () =>
  renderToStaticMarkup(<TaskModal task={null} profiles={[]} processos={[]} onClose={() => {}} onSave={async () => {}} />)

describe('formulário de cartão novo', () => {
  it('mostra o título como campo obrigatório, com nome', () => {
    expect(novoCartao()).toContain('Título (obrigatório)')
  })

  // Com o botão apagado, quem escrevia só na descrição não entendia o motivo.
  it('deixa clicar em "Criar cartão" sem título, para poder explicar o que falta', () => {
    const botao = novoCartao().match(/<button[^>]*>(?:(?!<\/button>).)*Criar cartão<\/button>/)?.[0]
    expect(botao).toBeDefined()
    expect(botao).not.toMatch(/\sdisabled=""/)
  })
})
