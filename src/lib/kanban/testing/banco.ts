/* eslint-disable @typescript-eslint/no-explicit-any -- banco e storage em memória só para testes */
// O mínimo do cliente Supabase usado por comentários, anexos, importação e aviso do INPI, com várias tabelas.
type Linha = Record<string, any>

export function bancoFalso(tabelas: Record<string, Linha[]> = {}, unicos: Record<string, string[]> = {}) {
  let seq = 0
  const novoId = () => `00000000-0000-4000-8000-${String(++seq).padStart(12, '0')}`
  const from = (tabela: string) => {
    const linhas = (tabelas[tabela] ??= [])
    const filtros: Array<(r: Linha) => boolean> = []
    let op: 'select' | 'insert' | 'update' | 'delete' | 'upsert' = 'select'
    let payload: any
    let ordem: { c: string; asc: boolean } | null = null
    let faixa: [number, number] | null = null
    let conflito = 'id'
    let ignorarRepetido = false
    const repetida = (n: Linha) => (unicos[tabela] ?? []).some(chave => {
      const cols = chave.split(',')
      return cols.every(c => n[c] != null) && linhas.some(r => cols.every(c => r[c] === n[c]))
    })
    const inserir = (p: Linha) => {
      const n = { id: novoId(), criado_em: new Date().toISOString(), ...p }
      linhas.push(n)
      return n
    }
    const executar = (): { data: Linha[] | null; error: { code?: string; message: string } | null } => {
      if (op === 'insert' || op === 'upsert') {
        const itens: Linha[] = Array.isArray(payload) ? payload : [payload]
        const saida: Linha[] = []
        for (const item of itens) {
          if (op === 'upsert') {
            const atual = item[conflito] != null ? linhas.find(r => r[conflito] === item[conflito]) : undefined
            if (atual) { if (!ignorarRepetido) Object.assign(atual, item); continue }
          } else if (repetida(item)) return { data: null, error: { code: '23505', message: 'duplicado' } }
          saida.push(inserir(item))
        }
        return { data: saida.map(r => ({ ...r })), error: null }
      }
      let casa = linhas.filter(r => filtros.every(f => f(r)))
      if (op === 'update') casa.forEach(r => Object.assign(r, payload))
      if (op === 'delete') casa.forEach(r => linhas.splice(linhas.indexOf(r), 1))
      if (ordem) casa = [...casa].sort((a, b) => (a[ordem!.c] > b[ordem!.c] ? 1 : a[ordem!.c] < b[ordem!.c] ? -1 : 0) * (ordem!.asc ? 1 : -1))
      if (faixa) casa = casa.slice(faixa[0], faixa[1] + 1)
      return { data: casa.map(r => ({ ...r })), error: null }
    }
    const um = async () => { const r = executar(); return { data: r.data?.[0] ?? null, error: r.error } }
    const q: any = {
      select: () => q,
      eq: (c: string, v: unknown) => { filtros.push(r => r[c] === v); return q },
      is: (c: string, v: unknown) => { filtros.push(r => (r[c] ?? null) === v); return q },
      in: (c: string, v: unknown[]) => { filtros.push(r => v.includes(r[c])); return q },
      ilike: (c: string, v: string) => { filtros.push(r => String(r[c] ?? '').toLowerCase() === v.toLowerCase()); return q },
      order: (c: string, o?: { ascending?: boolean }) => { ordem = { c, asc: o?.ascending !== false }; return q },
      limit: (n: number) => { faixa = [0, n - 1]; return q },
      range: (a: number, b: number) => { faixa = [a, b]; return q },
      insert: (p: any) => { op = 'insert'; payload = p; return q },
      upsert: (p: any, o?: { onConflict?: string; ignoreDuplicates?: boolean }) => { op = 'upsert'; payload = p; conflito = o?.onConflict ?? 'id'; ignorarRepetido = !!o?.ignoreDuplicates; return q },
      update: (p: any) => { op = 'update'; payload = p; return q },
      delete: () => { op = 'delete'; return q },
      single: um,
      maybeSingle: um,
      then: (ok: any, falha: any) => Promise.resolve(executar()).then(ok, falha),
    }
    return q
  }

  const arquivos = new Map<string, number>()
  const storage = {
    createSignedUploadUrl: async (caminho: string) => ({ data: { token: `tok:${caminho}` }, error: null }),
    createSignedUrl: async (caminho: string, _s: number, o?: { download?: string }) => ({ data: { signedUrl: `https://storage/${caminho}?download=${o?.download ?? ''}` }, error: null }),
    list: async (pasta: string, o?: { search?: string }) => ({
      data: [...arquivos.entries()]
        .filter(([c]) => c.startsWith(`${pasta}/`) && c.includes(o?.search ?? ''))
        .map(([c, size]) => ({ name: c.slice(pasta.length + 1), metadata: { size } })),
      error: null,
    }),
    upload: async (caminho: string, corpo: ArrayBuffer) => { arquivos.set(caminho, corpo.byteLength); return { error: null } },
    remove: async (caminhos: string[]) => { caminhos.forEach(c => arquivos.delete(c)); return { error: null } },
  }
  return { db: { from }, storage, tabelas, arquivos }
}
