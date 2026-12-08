// Lembra a última lista de processos pesquisada, para o "voltar" de um processo não perder a pesquisa.
// Guardado só na aba aberta do navegador (sessionStorage).

type Memoria = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

const LISTA = 'processos:ultima-lista'
const ABERTO = 'processos:aberto'
const endereco = (consulta: string) => (consulta ? `/processos?${consulta}` : '/processos')

export function guardarLista(memoria: Memoria, consulta: string) {
  memoria.setItem(LISTA, endereco(consulta))
}

export function lerUltimaLista(memoria: Memoria | null) {
  const salvo = memoria?.getItem(LISTA) ?? ''
  return salvo === '/processos' || salvo.startsWith('/processos?') ? salvo : '/processos'
}

export function marcarAberto(memoria: Memoria, id: string) {
  memoria.setItem(ABERTO, JSON.stringify({ id, lista: lerUltimaLista(memoria) }))
}

/** O processo que tinha sido aberto a partir desta mesma lista (para rolar até ele). Vale uma vez. */
export function retomarAberto(memoria: Memoria, consulta: string): string | null {
  const salvo = memoria.getItem(ABERTO)
  memoria.removeItem(ABERTO)
  if (!salvo) return null
  const { id, lista } = JSON.parse(salvo) as { id: string; lista: string }
  return lista === endereco(consulta) ? id : null
}
