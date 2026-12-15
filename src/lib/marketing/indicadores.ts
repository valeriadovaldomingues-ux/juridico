// ─────────────────────────────────────────────────────────────────────────────
// Marketing & Inteligência Comercial — fórmulas dos indicadores.
//
// REGRA CENTRAL: ausência de informação nunca vira zero. Cada indicador devolve
//   { disponivel: true, valor, denominador, formula }   ou
//   { disponivel: false, motivo }
// "Zero informado" (ex.: 0 leads registrados) é um dado; "não informado" (null) não é.
//
// Sem dependências: usado pelo dashboard, relatórios e alertas.
// ─────────────────────────────────────────────────────────────────────────────

export type Denominador = { rotulo: string; valor: number }

export type IndicadorDisponivel = {
  disponivel: true
  valor: number
  /** O que foi dividido — aparece na tela para ninguém ter de adivinhar a base da taxa. */
  denominador: Denominador
  formula: string
}

export type IndicadorIndisponivel = { disponivel: false; motivo: string }

export type Indicador = IndicadorDisponivel | IndicadorIndisponivel

export type CacTotal =
  | (IndicadorDisponivel & { parcial: boolean; custosAusentes: string[] })
  | IndicadorIndisponivel

export type CustoAquisicao = { nome: string; valor: number | null }

/** Número usável: finito e não negativo. */
function valido(n: number | null | undefined): n is number {
  return typeof n === 'number' && Number.isFinite(n) && n >= 0
}

const indisponivel = (motivo: string): IndicadorIndisponivel => ({ disponivel: false, motivo })

/** Divisão protegida: devolve o motivo exato quando algo impede o cálculo. */
function dividir(
  numerador: number | null | undefined,
  denominador: number | null | undefined,
  nomes: { numerador: string; denominador: string; rotuloDenominador: string },
  formula: string,
  escala = 1,
): Indicador {
  if (numerador === null || numerador === undefined) return indisponivel(`${nomes.numerador} não informado`)
  if (denominador === null || denominador === undefined) return indisponivel(`${nomes.denominador} não informados`)
  if (!valido(numerador) || !valido(denominador)) return indisponivel('dado inválido (valor negativo ou não numérico)')
  if (denominador === 0) return indisponivel(`denominador zero (nenhum(a) ${nomes.rotuloDenominador} registrado(a))`)
  return {
    disponivel: true,
    valor: (numerador / denominador) * escala,
    denominador: { rotulo: nomes.rotuloDenominador, valor: denominador },
    formula,
  }
}

/** Custo por lead = investimento publicitário ÷ número de leads. */
export function custoPorLead(investimento: number | null, leads: number | null): Indicador {
  return dividir(investimento, leads,
    { numerador: 'investimento', denominador: 'leads', rotuloDenominador: 'leads' },
    'investimento publicitário ÷ número de leads')
}

/** Custo por reunião = investimento publicitário ÷ reuniões realizadas. */
export function custoPorReuniao(investimento: number | null, reunioes: number | null): Indicador {
  return dividir(investimento, reunioes,
    { numerador: 'investimento', denominador: 'reuniões', rotuloDenominador: 'reuniões' },
    'investimento publicitário ÷ reuniões')
}

/** CAC publicitário = investimento publicitário ÷ clientes adquiridos. */
export function cacPublicitario(investimento: number | null, clientesAdquiridos: number | null): Indicador {
  return dividir(investimento, clientesAdquiridos,
    { numerador: 'investimento', denominador: 'clientes adquiridos', rotuloDenominador: 'clientes adquiridos' },
    'investimento publicitário ÷ clientes adquiridos')
}

/**
 * CAC total = custos de aquisição DISPONÍVEIS ÷ clientes adquiridos.
 * Se algum custo não foi informado, o cálculo sai marcado como parcial e lista o que falta —
 * nunca como se o custo ausente fosse zero.
 */
export function cacTotal(custos: CustoAquisicao[], clientesAdquiridos: number | null): CacTotal {
  const informados = custos.filter(c => c.valor !== null && valido(c.valor))
  if (informados.length === 0) return indisponivel('nenhum custo de aquisição informado')
  const soma = informados.reduce((acc, c) => acc + (c.valor as number), 0)
  const base = dividir(soma, clientesAdquiridos,
    { numerador: 'custos', denominador: 'clientes adquiridos', rotuloDenominador: 'clientes adquiridos' },
    'custos de aquisição disponíveis ÷ clientes adquiridos')
  if (!base.disponivel) return base
  const custosAusentes = custos.filter(c => c.valor === null).map(c => c.nome)
  return { ...base, parcial: custosAusentes.length > 0, custosAusentes }
}

/**
 * Taxa de conversão (%) = contratos fechados ÷ oportunidades consideradas.
 * `rotuloBase` diz qual é a base (ex.: "leads qualificados") — o denominador é sempre exibido.
 */
export function taxaConversao(contratos: number | null, oportunidades: number | null, rotuloBase: string): Indicador {
  if (valido(contratos) && valido(oportunidades) && oportunidades > 0 && contratos > oportunidades) {
    return indisponivel(`dado inconsistente: ${contratos} contratos para ${oportunidades} ${rotuloBase}`)
  }
  return dividir(contratos, oportunidades,
    { numerador: 'contratos', denominador: rotuloBase, rotuloDenominador: rotuloBase },
    `contratos fechados ÷ ${rotuloBase}`, 100)
}

/** ROAS (×) = receita atribuída à publicidade ÷ investimento publicitário. */
export function roas(receita: number | null, investimento: number | null): Indicador {
  return dividir(receita, investimento,
    { numerador: 'receita', denominador: 'investimento', rotuloDenominador: 'investimento (R$)' },
    'receita atribuída ÷ investimento publicitário')
}

/** ROI (%) = (receita − custo) ÷ custo, sobre os custos disponíveis. */
export function roi(receita: number | null, custo: number | null): Indicador {
  if (receita === null || receita === undefined) return indisponivel('receita não informada')
  if (custo === null || custo === undefined) return indisponivel('custo não informado')
  if (!valido(receita) || !valido(custo)) return indisponivel('dado inválido (valor negativo ou não numérico)')
  if (custo === 0) return indisponivel('denominador zero (custo zero registrado)')
  // O retorno líquido pode ser negativo (prejuízo): por isso não passa por dividir().
  return {
    disponivel: true,
    valor: ((receita - custo) / custo) * 100,
    denominador: { rotulo: 'custo (R$)', valor: custo },
    formula: '(receita − custo) ÷ custo',
  }
}
