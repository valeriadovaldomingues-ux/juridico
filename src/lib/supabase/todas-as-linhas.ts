// O Supabase entrega no máximo 1.000 linhas por pedido: busca em blocos até acabar.
// A consulta precisa ter ordem fixa (termine com .order('id')), senão um bloco repete linhas do outro.
export async function todasAsLinhas<T>(
  montar: (de: number, ate: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
): Promise<T[]> {
  const tudo: T[] = []
  for (let de = 0; ; de += 1000) {
    const { data, error } = await montar(de, de + 999)
    if (error) throw new Error(error.message)
    tudo.push(...(data ?? []))
    if (!data || data.length < 1000) break
  }
  return tudo
}
