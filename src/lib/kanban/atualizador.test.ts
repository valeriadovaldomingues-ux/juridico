import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { criarAtualizador } from './atualizador'

describe('criarAtualizador', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  it('junta vários avisos seguidos em uma única atualização', async () => {
    const executar = vi.fn().mockResolvedValue(undefined)
    const a = criarAtualizador({ executar, pausado: () => false, esperaMs: 800, novaTentativaMs: 2000 })
    a.pedir(); a.pedir(); a.pedir()
    await vi.advanceTimersByTimeAsync(799)
    expect(executar).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(2)
    expect(executar).toHaveBeenCalledTimes(1)
    a.parar()
  })

  it('não atualiza enquanto alguém edita ou arrasta; tenta de novo depois', async () => {
    const executar = vi.fn().mockResolvedValue(undefined)
    let ocupado = true
    const a = criarAtualizador({ executar, pausado: () => ocupado, esperaMs: 800, novaTentativaMs: 2000 })
    a.pedir()
    await vi.advanceTimersByTimeAsync(800)
    expect(executar).not.toHaveBeenCalled()
    ocupado = false
    await vi.advanceTimersByTimeAsync(2000)
    expect(executar).toHaveBeenCalledTimes(1)
    a.parar()
  })

  it('um aviso que chega durante a atualização pede outra logo em seguida', async () => {
    let liberar: () => void = () => {}
    const executar = vi.fn().mockImplementationOnce(() => new Promise<void>(r => { liberar = r })).mockResolvedValue(undefined)
    const a = criarAtualizador({ executar, pausado: () => false, esperaMs: 800, novaTentativaMs: 2000 })
    a.pedir()
    await vi.advanceTimersByTimeAsync(800)
    expect(executar).toHaveBeenCalledTimes(1)
    a.pedir()
    await vi.advanceTimersByTimeAsync(1000)
    expect(executar).toHaveBeenCalledTimes(1)
    liberar()
    await vi.advanceTimersByTimeAsync(900)
    expect(executar).toHaveBeenCalledTimes(2)
    a.parar()
  })

  it('erro na atualização não derruba o quadro nem impede a próxima', async () => {
    const executar = vi.fn().mockRejectedValueOnce(new Error('rede')).mockResolvedValue(undefined)
    const a = criarAtualizador({ executar, pausado: () => false, esperaMs: 800, novaTentativaMs: 2000 })
    a.pedir()
    await vi.advanceTimersByTimeAsync(800)
    a.pedir()
    await vi.advanceTimersByTimeAsync(800)
    expect(executar).toHaveBeenCalledTimes(2)
    a.parar()
  })

  it('depois de parar, nada mais acontece', async () => {
    const executar = vi.fn().mockResolvedValue(undefined)
    const a = criarAtualizador({ executar, pausado: () => false, esperaMs: 800, novaTentativaMs: 2000 })
    a.pedir()
    a.parar()
    await vi.advanceTimersByTimeAsync(5000)
    expect(executar).not.toHaveBeenCalled()
  })
})
