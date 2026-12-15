// ─────────────────────────────────────────────────────────────────────────────
// Marketing — simulador de orçamento (Fase 3).
//
// É um CENÁRIO HIPOTÉTICO calculado só com o histórico realmente informado. Nunca é
// previsão. Recusa-se a simular quando a base é pequena. A faixa (mínimo–máximo) vem
// dos extremos reais das campanhas observadas, não de percentuais inventados.
// ─────────────────────────────────────────────────────────────────────────────

export type CampanhaHistorica = {
  investimento: number | null
  leads: number | null
  contratos: number | null
  receita_gerada: number | null
}

export type Faixa = { minimo: number; central: number; maximo: number }

export const MINIMO_CAMPANHAS = 2
export const MINIMO_LEADS = 20
export const AVISO_SIMULACAO =
  'Cenário hipotético calculado só com o histórico informado. Não é previsão nem garantia de resultado: o desempenho futuro pode ser diferente. A decisão sobre o orçamento é dos sócios.'

export type Simulacao =
  | { disponivel: false; motivo: string }
  | {
      disponivel: true
      valor: number
      base: { consideradas: number; total: number }
      leads: Faixa
      contratos: Faixa | null
      receita: Faixa | null
      premissas: string[]
      aviso: string
    }

const indisponivel = (motivo: string): Simulacao => ({ disponivel: false, motivo })
const soma = (n: number[]) => n.reduce((a, b) => a + b, 0)

export function simularOrcamento(valor: number, campanhas: CampanhaHistorica[]): Simulacao {
  if (typeof valor !== 'number' || !Number.isFinite(valor) || valor <= 0) return indisponivel('Informe um valor de orçamento maior que zero.')

  const base = campanhas.filter((c): c is CampanhaHistorica & { investimento: number; leads: number } =>
    c.investimento !== null && c.investimento > 0 && c.leads !== null)
  if (base.length < MINIMO_CAMPANHAS) {
    return indisponivel(`É preciso ter ao menos ${MINIMO_CAMPANHAS} campanhas com investimento e leads informados; há ${base.length}.`)
  }
  const totalLeads = soma(base.map(c => c.leads))
  if (totalLeads < MINIMO_LEADS) {
    return indisponivel(`O histórico tem só ${totalLeads} leads no total (mínimo ${MINIMO_LEADS}); pouco para estimar com honestidade.`)
  }

  const custoCentral = soma(base.map(c => c.investimento)) / totalLeads
  const custos = base.filter(c => c.leads > 0).map(c => c.investimento / c.leads)
  const leadsCentral = valor / custoCentral
  const leads: Faixa = {
    minimo: Math.min(valor / Math.max(...custos), leadsCentral),
    central: leadsCentral,
    maximo: Math.max(valor / Math.min(...custos), leadsCentral),
  }

  const premissas = [
    `Base: ${base.length} de ${campanhas.length} campanhas (as demais não têm investimento e leads informados).`,
    `Custo por lead observado: ${custoCentral.toFixed(2).replace('.', ',')} reais (soma do investimento ÷ soma dos leads da base).`,
  ]

  // contratos: conversão observada em campanhas com leads e contratos informados
  const comContratos = base.filter((c): c is typeof c & { contratos: number } => c.contratos !== null && c.leads > 0)
  let contratos: Faixa | null = null
  if (comContratos.length === 0) {
    premissas.push('Contratos não estimados: nenhuma campanha da base tem contratos informados.')
  } else {
    const convs = comContratos.map(c => c.contratos / c.leads)
    const conv = soma(comContratos.map(c => c.contratos)) / soma(comContratos.map(c => c.leads))
    contratos = {
      minimo: leads.minimo * Math.min(...convs, conv),
      central: leadsCentral * conv,
      maximo: leads.maximo * Math.max(...convs, conv),
    }
    premissas.push(`Conversão lead → contrato observada: ${(conv * 100).toFixed(1).replace('.', ',')}% (${comContratos.length} campanha(s) com contratos informados).`)
  }

  // receita: ticket observado em campanhas com contratos > 0 e receita informada
  let receita: Faixa | null = null
  if (contratos) {
    const comReceita = campanhas.filter((c): c is CampanhaHistorica & { contratos: number; receita_gerada: number } =>
      c.contratos !== null && c.contratos > 0 && c.receita_gerada !== null)
    if (comReceita.length === 0) {
      premissas.push('Receita não estimada: nenhuma campanha com contratos tem receita informada.')
    } else {
      const tickets = comReceita.map(c => c.receita_gerada / c.contratos)
      const ticket = soma(comReceita.map(c => c.receita_gerada)) / soma(comReceita.map(c => c.contratos))
      receita = {
        minimo: contratos.minimo * Math.min(...tickets, ticket),
        central: contratos.central * ticket,
        maximo: contratos.maximo * Math.max(...tickets, ticket),
      }
      premissas.push(`Receita média por contrato observada: ${ticket.toFixed(2).replace('.', ',')} reais (${comReceita.length} campanha(s)).`)
    }
  }

  return { disponivel: true, valor, base: { consideradas: base.length, total: campanhas.length }, leads, contratos, receita, premissas, aviso: AVISO_SIMULACAO }
}
