// Decide, a partir dos resultados das consultas, QUAIS registros nascem. Puro e testável.
// Regras (as mesmas do protótipo aprovado):
//  - consulta com falha nunca é "sem publicação": vira alerta de consulta inconclusiva e fica pendente;
//  - a primeira rodada real só gera registro de publicações da semana anterior; as mais antigas viram "marco inicial";
//  - depois, vale a janela de 30 dias, mas o identificador da publicação impede repetir o que já foi tratado;
//  - várias publicações novas do mesmo processo na mesma rodada = UM registro.

import type { Janelas } from './util'
import type { PublicacaoDJEN } from './util'

export interface ResultadoProcesso { publicacoes: PublicacaoDJEN[]; erro: string | null; tentativas: number; falhaRegistrada?: boolean }

export interface Plano {
  /** processo → publicações novas, em ordem de data */
  grupos: Array<{ cnj: string; publicacoes: PublicacaoDJEN[] }>
  /** publicações antigas (anteriores à implantação): só guardar o identificador */
  marcoInicial: Array<{ cnj: string; publicacao: PublicacaoDJEN }>
  /** consultas que falharam em definitivo */
  falhas: Array<{ cnj: string; erro: string; tentativas: number }>
  /** já tratadas antes (ignoradas) */
  jaTratadas: number
  consultasConcluidas: number
}

export function planejarRegistros(
  resultados: Record<string, ResultadoProcesso>,
  janelas: Pick<Janelas, 'criacao'>,
  primeiraRodada: boolean,
  tratadas: ReadonlySet<string>,
): Plano {
  const plano: Plano = { grupos: [], marcoInicial: [], falhas: [], jaTratadas: 0, consultasConcluidas: 0 }
  for (const cnj of Object.keys(resultados).sort()) {
    const r = resultados[cnj]
    if (r.erro) { plano.falhas.push({ cnj, erro: r.erro, tentativas: r.tentativas }); continue }
    plano.consultasConcluidas++
    const novas: PublicacaoDJEN[] = []
    for (const p of r.publicacoes) {
      if (tratadas.has(p.id)) { plano.jaTratadas++; continue }
      if (primeiraRodada && p.data < janelas.criacao.inicio) { plano.marcoInicial.push({ cnj, publicacao: p }); continue }
      if (p.data >= janelas.criacao.inicio && p.data <= janelas.criacao.fim) novas.push(p)
    }
    if (novas.length) plano.grupos.push({ cnj, publicacoes: novas })
  }
  return plano
}

/**
 * Disjuntor: se a própria rede/WAF está barrando o servidor, as consultas falham em série. Em vez de criar 200 alertas
 * iguais, a rodada pára e avisa uma vez. Dispara com `limite` falhas seguidas e nenhum sucesso nesse trecho.
 */
export function deveInterromper(ultimos: Array<{ erro: string | null }>, limite = 8): boolean {
  if (ultimos.length < limite) return false
  return ultimos.slice(-limite).every(r => r.erro)
}
