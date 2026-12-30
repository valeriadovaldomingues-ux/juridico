// ─── Bloco "PRÉ-DEPURAÇÃO" que entra na descrição do cartão do Kanban ─────────────
//
// Função pura. Regras (aprovadas em 15/12/2026):
//   • só ACRESCENTA ao texto do cartão: nunca apaga nem reescreve o que já existe;
//   • um bloco por cartão: se já existe, devolve a descrição como estava (idempotente);
//   • sempre UM nome de responsável, com o motivo; tudo é sugestão, quem decide é o responsável;
//   • a linha "[tipo: … | avaliação: …]" é lida por máquina, para contar a carga por tipo depois.

import type { ResultadoPrazo } from './calendario-forense'

export type TipoAto = 'sentenca' | 'acordao' | 'interlocutoria' | 'despacho' | 'guia' | 'outro'
export type Avaliacao = 'favoravel' | 'desfavoravel' | 'parcial' | 'neutro' | 'nao_se_aplica'

export type AtoClassificado = {
  /** Dia em que a rotina rodou (AAAA-MM-DD). */
  data: string
  processo: string
  cliente?: string | null
  area?: string | null
  /** Data de disponibilização no Diário (AAAA-MM-DD). */
  disponibilizacao: string
  oQueSaiu: string
  dispositivo?: string | null
  tipoAto: TipoAto
  cunhoDecisorio: boolean
  avaliacao: Avaliacao
  providencia: string
  /** Quantidade de dias do prazo da providência (vazio quando não há prazo). */
  prazoDias?: number | null
  prazo?: ResultadoPrazo | null
  responsavelSugerido: string
  motivoResponsavel: string
  riscoImediato?: string | null
}

const MARCADOR = 'PRÉ-DEPURAÇÃO'
const br = (iso: string) => iso.split('-').reverse().join('/')

export function formatarBloco(a: AtoClassificado): string {
  const linhas: string[] = [
    `${MARCADOR} — ${br(a.data)}`,
    `[tipo: ${a.tipoAto} | avaliação: ${a.avaliacao}]`,
    `Processo: ${a.processo}${a.cliente ? ` · Cliente: ${a.cliente}` : ''}${a.area ? ` · Área: ${a.area}` : ''}`,
    `O que saiu: ${a.oQueSaiu}${a.cunhoDecisorio ? '' : ' (sem cunho decisório)'}`,
  ]
  if (a.dispositivo) linhas.push(`Dispositivo: ${a.dispositivo}`)
  linhas.push(`Providência sugerida: ${a.providencia}`)
  if (a.prazo) {
    const p = a.prazo
    let linha = `Prazo${a.prazoDias ? ` (${a.prazoDias} dias)` : ''}: Disponibilização ${br(a.disponibilizacao)} → publicação ${br(p.publicacao)} → início ${br(p.inicio)} → vencimento ${br(p.vencimento)}`
    if (p.vencimentoSeFacultativosSuspenderem !== p.vencimento) linha += ` (ou ${br(p.vencimentoSeFacultativosSuspenderem)} se o tribunal suspender o expediente)`
    linhas.push(`${linha} — CONFERIR (cálculo sugerido, recesso de 20/12 a 20/01 já descontado)`)
    if (p.motivos.length) linhas.push(`Atenção ao prazo: ${p.motivos.join('; ')}`)
  } else {
    linhas.push('Prazo: nenhum prazo identificado no ato')
  }
  linhas.push(`Responsável sugerido: ${a.responsavelSugerido} — ${a.motivoResponsavel}`)
  linhas.push(`Risco imediato: ${a.riscoImediato ? a.riscoImediato : 'nenhum identificado'}`)
  linhas.push('Isto é sugestão da pré-depuração: quem decide a providência é o responsável.')
  return linhas.join('\n')
}

export function temBloco(descricao: string | null | undefined): boolean {
  return !!descricao && descricao.includes(`${MARCADOR} — `)
}

/** Acrescenta o bloco depois do texto existente. Se já houver um bloco, devolve a descrição como estava. */
export function acrescentarBloco(descricao: string | null | undefined, bloco: string): string {
  const atual = descricao ?? ''
  if (temBloco(atual)) return atual
  return atual.trim() === '' ? bloco : `${atual.replace(/\s+$/, '')}\n\n${bloco}`
}

/** Lê de volta o tipo e a avaliação gravados no bloco (para a contagem de carga por tipo). */
export function lerTipoEAvaliacao(descricao: string | null | undefined): { tipo: TipoAto; avaliacao: Avaliacao } | null {
  const m = descricao?.match(/\[tipo: ([a-z_]+) \| avaliação: ([a-z_]+)\]/)
  return m ? { tipo: m[1] as TipoAto, avaliacao: m[2] as Avaliacao } : null
}

/** Tempo mínimo da leitura: 4 min para despacho/decisão/guia, 10 min para sentença ou acórdão. */
export function minutosDeLeitura(tipo: TipoAto): number {
  return tipo === 'sentenca' || tipo === 'acordao' ? 10 : 4
}
