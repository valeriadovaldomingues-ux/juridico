// Banco em memória para os testes de exclusão: aplica de verdade os filtros eq/neq em select e delete.
type Linha = Record<string, unknown>

/** falhas: 'select' | 'insert' | 'delete' devolve erro; 'sem-efeito' simula a regra do banco barrando o delete em silêncio. */
export function dbMemoria(tabelas: Record<string, Linha[]>, falhas: Record<string, 'select' | 'insert' | 'delete' | 'sem-efeito'> = {}) {
  const from = (nome: string) => {
    const filtros: ((l: Linha) => boolean)[] = []
    let apagar = false
    let novo: Linha | null = null
    const linhas = () => (tabelas[nome] ??= []).filter(l => filtros.every(f => f(l)))
    const executar = () => {
      const op = novo ? 'insert' : apagar ? 'delete' : 'select'
      if (falhas[nome] === op) return { data: null, error: { message: `falha em ${nome}` } }
      if (novo) { (tabelas[nome] ??= []).push(novo); return { data: null, error: null } }
      if (apagar) {
        const removidas = falhas[nome] === 'sem-efeito' ? [] : linhas()
        const alvo = new Set(removidas)
        tabelas[nome] = tabelas[nome].filter(l => !alvo.has(l))
        return { data: removidas, error: null }
      }
      return { data: linhas(), error: null }
    }
    const q = {
      select: () => q,
      eq: (coluna: string, valor: unknown) => { filtros.push(l => l[coluna] === valor); return q },
      neq: (coluna: string, valor: unknown) => { filtros.push(l => l[coluna] !== valor); return q },
      delete: () => { apagar = true; return q },
      insert: (v: Linha) => { novo = v; return q },
      maybeSingle: async () => falhas[nome] === 'select'
        ? { data: null, error: { message: `falha em ${nome}` } }
        : { data: linhas()[0] ?? null, error: null },
      then: (resolver: (r: unknown) => unknown) => Promise.resolve(executar()).then(resolver),
    }
    return q
  }
  return { db: { from }, tabelas }
}
