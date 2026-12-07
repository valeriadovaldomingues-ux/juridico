// "Ordenar por" do Kanban (como no Trello). É preferência de VISUALIZAÇÃO de cada pessoa (guardada no navegador):
// não grava nada no banco, não muda a ordem que os outros veem e "Minha ordem" volta ao arranjo manual.

import { compararTarefas } from '@/lib/kanban.service'
import type { KanbanPrioridade, KanbanTask } from '@/types/kanban'

export type Ordenacao = 'manual' | 'entrega_proxima' | 'entrega_distante' | 'recentes' | 'antigos' | 'titulo' | 'prioridade'

export const OPCOES_ORDENACAO: Array<{ valor: Ordenacao; rotulo: string }> = [
  { valor: 'manual',           rotulo: 'Minha ordem (arrastar)' },
  { valor: 'entrega_proxima',  rotulo: 'Data de entrega (mais próxima)' },
  { valor: 'entrega_distante', rotulo: 'Data de entrega (mais distante)' },
  { valor: 'recentes',         rotulo: 'Criados mais recentemente' },
  { valor: 'antigos',          rotulo: 'Criados há mais tempo' },
  { valor: 'prioridade',       rotulo: 'Prioridade (urgente primeiro)' },
  { valor: 'titulo',           rotulo: 'Título (A–Z)' },
]

export const ehOrdenacao = (v: unknown): v is Ordenacao => OPCOES_ORDENACAO.some(o => o.valor === v)

const PESO: Record<KanbanPrioridade, number> = { urgente: 0, alta: 1, media: 2, baixa: 3 }

/** Cópia ordenada. Cartão sem data de entrega vai sempre para o fim; empates seguem a ordem manual. */
export function ordenarCartoes(tasks: KanbanTask[], ordenacao: Ordenacao): KanbanTask[] {
  const porData = (sentido: 1 | -1) => (a: KanbanTask, b: KanbanTask) => {
    if (!a.data && !b.data) return 0
    if (!a.data) return 1
    if (!b.data) return -1
    return sentido * a.data.localeCompare(b.data)
  }
  const principal: Record<Ordenacao, (a: KanbanTask, b: KanbanTask) => number> = {
    manual:           () => 0,
    entrega_proxima:  porData(1),
    entrega_distante: porData(-1),
    recentes:         (a, b) => b.created_at.localeCompare(a.created_at),
    antigos:          (a, b) => a.created_at.localeCompare(b.created_at),
    prioridade:       (a, b) => PESO[a.prioridade] - PESO[b.prioridade] || porData(1)(a, b),
    titulo:           (a, b) => a.titulo.localeCompare(b.titulo, 'pt-BR', { numeric: true, sensitivity: 'base' }),
  }
  return [...tasks].sort((a, b) => principal[ordenacao](a, b) || compararTarefas(a, b))
}

// ── Preferência no navegador ─────────────────────────────────────────────────────────────────────────────────────────

/** `padrao` vale para todas as colunas; `colunas` guarda as escolhas individuais. */
export interface PreferenciaOrdenacao { padrao: Ordenacao; colunas: Record<string, Ordenacao> }

export const PREFERENCIA_VAZIA: PreferenciaOrdenacao = { padrao: 'manual', colunas: {} }
const CHAVE = 'pedv:kanban:ordenacao'

export function interpretarPreferencia(bruto: string | null): PreferenciaOrdenacao {
  try {
    const j = JSON.parse(bruto ?? '') as Partial<PreferenciaOrdenacao>
    const colunas = Object.fromEntries(Object.entries(j.colunas ?? {}).filter((e): e is [string, Ordenacao] => ehOrdenacao(e[1])))
    return { padrao: ehOrdenacao(j.padrao) ? j.padrao : 'manual', colunas }
  } catch {
    return PREFERENCIA_VAZIA
  }
}

export const ordenacaoDaColuna = (p: PreferenciaOrdenacao, coluna: string): Ordenacao => p.colunas[coluna] ?? p.padrao

export function lerPreferencia(quadro: 'office' | 'personal'): PreferenciaOrdenacao {
  try { return interpretarPreferencia(localStorage.getItem(`${CHAVE}:${quadro}`)) } catch { return PREFERENCIA_VAZIA }
}

export function gravarPreferencia(quadro: 'office' | 'personal', p: PreferenciaOrdenacao) {
  try { localStorage.setItem(`${CHAVE}:${quadro}`, JSON.stringify(p)) } catch { /* a preferência só não persiste */ }
}

export const AVISO_COLUNA_ORDENADA = 'Esta coluna está ordenada automaticamente. Para arrastar e arrumar do seu jeito, escolha "Minha ordem" em Ordenar por.'
