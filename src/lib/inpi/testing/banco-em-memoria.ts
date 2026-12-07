/* eslint-disable @typescript-eslint/no-explicit-any -- banco em memória só para testes */
// Ambiente de teste: o mínimo do cliente Supabase que as rotas de software usam, sem tocar em banco real.
export function bancoEmMemoria(linhas: Array<Record<string, any>> = []) {
  let seq = 0
  const novoId = () => `00000000-0000-4000-8000-${String(++seq).padStart(12, '0')}`
  const from = () => {
    const filtros: Array<(r: any) => boolean> = []
    let op: 'select' | 'insert' | 'update' | 'delete' = 'select'
    let payload: any
    // devolve cópias, como um banco de verdade
    const executar = () => aplicar().map(r => ({ ...r }))
    const aplicar = () => {
      const casa = linhas.filter(r => filtros.every(f => f(r)))
      if (op === 'insert') { const n = { id: novoId(), created_at: new Date().toISOString(), data_concessao: null, prorrogacoes: 0, ...payload }; linhas.push(n); return [n] }
      if (op === 'update') { casa.forEach(r => Object.assign(r, payload)); return casa }
      if (op === 'delete') { casa.forEach(r => linhas.splice(linhas.indexOf(r), 1)); return casa }
      return casa
    }
    const q: any = {
      select: () => q,
      eq: (c: string, v: unknown) => { filtros.push(r => r[c] === v); return q },
      insert: (p: any) => { op = 'insert'; payload = p; return q },
      update: (p: any) => { op = 'update'; payload = p; return q },
      delete: () => { op = 'delete'; return q },
      single: async () => ({ data: executar()[0] ?? null, error: null }),
      maybeSingle: async () => ({ data: executar()[0] ?? null, error: null }),
      then: (ok: any, falha: any) => Promise.resolve({ data: executar(), error: null }).then(ok, falha),
    }
    return q
  }
  return { cliente: { from }, linhas }
}
