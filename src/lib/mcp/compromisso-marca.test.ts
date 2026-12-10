import { describe, expect, it } from 'vitest'
import { FERRAMENTAS_ESCRITA } from './ferramentas-escrita'

const atualizar = FERRAMENTAS_ESCRITA.find(f => f.name === 'atualizar_compromisso')!
const ID = '44444444-4444-4444-4444-444444444444'
const ctx = (db: unknown) => ({ db, userId: 'u1', nome: 'Débora Brito' }) as never

function dbFalso(descricaoAtual: string | null) {
  const updates: Record<string, unknown>[] = []
  const db = {
    from: () => {
      const c: Record<string, unknown> = {}
      for (const m of ['eq', 'limit', 'select']) c[m] = () => c
      c.maybeSingle = async () => ({ data: { id: ID, tipo: 'tarefa', processo_id: null, descricao: descricaoAtual }, error: null })
      c.update = (v: Record<string, unknown>) => { updates.push(v); return { eq: async () => ({ error: null }) } }
      return c
    },
  }
  return { db, updates }
}

describe('atualizar_compromisso: a marca "registrado via Claude" não repete', () => {
  it('editar a descrição devolvendo o texto que já tinha a marca grava uma marca só', async () => {
    const lido = 'Levar documentos.\n\n[registrado via Claude por Débora Brito]'
    const { db, updates } = dbFalso(lido)
    await atualizar.executar({ id: ID, descricao: `${lido}\n\nAcréscimo.`, confirmar: true }, ctx(db))
    const grava = String(updates[0].descricao)
    expect(grava.match(/registrado via Claude/g)).toHaveLength(1)
    expect(grava.startsWith('Levar documentos.')).toBe(true)
    expect(grava).toContain('Acréscimo.')
  })

  it('a prévia (sem confirmar) já mostra o texto com uma marca só e não grava', async () => {
    const lido = 'Texto.\n\n[registrado via Claude por Débora Brito]\n\n[registrado via Claude por Débora Brito]'
    const { db, updates } = dbFalso(lido)
    const r = await atualizar.executar({ id: ID, descricao: lido }, ctx(db)) as { resumo: { mudancas: { descricao: { depois: string } } } }
    expect(updates).toHaveLength(0)
    expect(r.resumo.mudancas.descricao.depois.match(/registrado via Claude/g)).toHaveLength(1)
  })

  it('compromisso sem marca ganha a de quem editou', async () => {
    const { db, updates } = dbFalso('antigo')
    await atualizar.executar({ id: ID, descricao: 'novo texto', confirmar: true }, ctx(db))
    expect(updates[0].descricao).toBe('novo texto\n\n[registrado via Claude por Débora Brito]')
  })
})
