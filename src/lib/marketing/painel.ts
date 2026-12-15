import {
  cacPublicitario, custoPorLead, custoPorReuniao, roas, roi, taxaConversao, type Indicador,
} from './indicadores'

// ─────────────────────────────────────────────────────────────────────────────
// Marketing & Inteligência Comercial — consolidação do painel, orçamento e alertas.
//
// Funções puras (sem banco): recebem linhas já carregadas e devolvem o que a tela mostra.
// Regra central: ausência de informação NUNCA vira zero (ver indicadores.ts).
// Alertas descrevem FATOS observáveis; não atribuem culpa nem causa.
// ─────────────────────────────────────────────────────────────────────────────

export type EstadoCampo = 'informado' | 'zero' | 'nao_informado' | 'nao_aplicavel'

export type CampanhaPainel = {
  id: string
  nome: string
  canal_id: string
  status: string
  leads: number | null
  leads_qualificados: number | null
  reunioes: number | null
  propostas: number | null
  contratos: number | null
  receita_gerada: number | null
  nao_aplicavel: string[]
  metricas_atualizadas_em: string | null
}

export type InvestimentoPainel = {
  campanha_id: string | null
  canal_id: string
  data: string
  valor: number
  situacao: 'informado' | 'validado' | 'estornado' | string
}

export type OrcamentoPainel = { mes: string; canal_id: string | null; valor_aprovado: number; aprovado_em: string }

/** Zero ≠ não informado ≠ não se aplica. */
export function estadoDoCampo<K extends keyof CampanhaPainel>(c: CampanhaPainel, campo: K): EstadoCampo {
  if (c.nao_aplicavel.includes(campo as string)) return 'nao_aplicavel'
  const v = c[campo]
  if (v === null || v === undefined) return 'nao_informado'
  if (v === 0) return 'zero'
  return 'informado'
}

/** Soma só os valores informados e diz quantos faltaram. Tudo ausente → valor null (nunca 0). */
export function somar(valores: Array<number | null | undefined>): { valor: number | null; informados: number; ausentes: number } {
  const informados = valores.filter((v): v is number => typeof v === 'number' && Number.isFinite(v))
  return {
    valor: informados.length === 0 ? null : informados.reduce((a, b) => a + b, 0),
    informados: informados.length,
    ausentes: valores.length - informados.length,
  }
}

/** Investimento de uma campanha = lançamentos não estornados. Sem lançamentos → null (não informado). */
export function investimentoDaCampanha(investimentos: InvestimentoPainel[], campanhaId: string) {
  const validos = investimentos.filter(i => i.campanha_id === campanhaId && i.situacao !== 'estornado')
  return {
    valor: validos.length === 0 ? null : validos.reduce((a, i) => a + i.valor, 0),
    lancamentos: validos.length,
    validados: validos.filter(i => i.situacao === 'validado').length,
  }
}

/** Orçamento vigente do mês (canal null = total do mês): vale a aprovação mais recente. */
export function orcamentoAprovado(orcamentos: OrcamentoPainel[], mes: string, canalId: string | null): number | null {
  const doMes = orcamentos
    .filter(o => o.mes === mes && o.canal_id === canalId)
    .sort((a, b) => b.aprovado_em.localeCompare(a.aprovado_em))
  return doMes.length ? doMes[0].valor_aprovado : null
}

export type SituacaoOrcamento = 'sem_orcamento' | 'sem_gasto_informado' | 'ok' | 'proximo_limite' | 'ultrapassado'

export function situacaoOrcamento(
  aprovado: number | null, utilizado: number | null, alertaPercentual: number,
): { situacao: SituacaoOrcamento; percentual: number | null; saldo: number | null } {
  if (aprovado === null) return { situacao: 'sem_orcamento', percentual: null, saldo: null }
  if (utilizado === null) return { situacao: 'sem_gasto_informado', percentual: null, saldo: null }
  const percentual = aprovado === 0 ? (utilizado > 0 ? Infinity : 0) : (utilizado / aprovado) * 100
  const saldo = aprovado - utilizado
  if (utilizado > aprovado) return { situacao: 'ultrapassado', percentual, saldo }
  if (percentual >= alertaPercentual) return { situacao: 'proximo_limite', percentual, saldo }
  return { situacao: 'ok', percentual, saldo }
}

export type TipoAlerta =
  | 'sem_atualizacao' | 'investimento_sem_validacao' | 'investimento_sem_lead'
  | 'leads_sem_reuniao' | 'reunioes_sem_contrato'

export type Alerta = { tipo: TipoAlerta; campanhaId: string; mensagem: string }

const MS_DIA = 24 * 60 * 60 * 1000

/**
 * Alertas por campanha. Só campanhas em andamento (ativa/pausada) são avaliadas.
 * "Nenhum lead" só vale com leads = 0 INFORMADO; leads não informados não disparam essa regra.
 */
export function alertasDeCampanhas(
  campanhas: CampanhaPainel[], investimentos: InvestimentoPainel[],
  config: { dias_sem_atualizacao: number }, hoje: Date,
): Alerta[] {
  const alertas: Alerta[] = []
  for (const c of campanhas) {
    if (c.status !== 'ativa' && c.status !== 'pausada') continue
    const invest = investimentoDaCampanha(investimentos, c.id)

    if (c.status === 'ativa') {
      if (!c.metricas_atualizadas_em) {
        alertas.push({ tipo: 'sem_atualizacao', campanhaId: c.id, mensagem: `"${c.nome}" está ativa e nenhum resultado foi registrado até agora.` })
      } else {
        const dias = Math.floor((hoje.getTime() - new Date(c.metricas_atualizadas_em).getTime()) / MS_DIA)
        if (dias > config.dias_sem_atualizacao) {
          alertas.push({ tipo: 'sem_atualizacao', campanhaId: c.id, mensagem: `"${c.nome}" não tem atualização de resultados há ${dias} dias (limite configurado: ${config.dias_sem_atualizacao}).` })
        }
      }
    }
    if (invest.lancamentos > 0 && invest.validados < invest.lancamentos) {
      alertas.push({ tipo: 'investimento_sem_validacao', campanhaId: c.id, mensagem: `"${c.nome}" tem ${invest.lancamentos - invest.validados} lançamento(s) de investimento ainda não validado(s) pelo financeiro.` })
    }
    if ((invest.valor ?? 0) > 0 && c.leads === 0 && estadoDoCampo(c, 'leads') !== 'nao_aplicavel') {
      alertas.push({ tipo: 'investimento_sem_lead', campanhaId: c.id, mensagem: `"${c.nome}" registra investimento e 0 leads.` })
    }
    if ((c.leads ?? 0) > 0 && c.reunioes === 0) {
      alertas.push({ tipo: 'leads_sem_reuniao', campanhaId: c.id, mensagem: `"${c.nome}" registra ${c.leads} lead(s) e 0 reuniões.` })
    }
    if ((c.reunioes ?? 0) > 0 && c.contratos === 0) {
      alertas.push({ tipo: 'reunioes_sem_contrato', campanhaId: c.id, mensagem: `"${c.nome}" registra ${c.reunioes} reunião(ões) e 0 contratos.` })
    }
  }
  return alertas
}

/** "Em atraso" não é gravado: prazo vencido (antes de hoje) e ainda sem resposta nem conclusão. */
export function solicitacaoEmAtraso(s: { prazo: string | null; status: string }, hoje: Date): boolean {
  if (!s.prazo) return false
  if (s.status === 'respondida' || s.status === 'concluida') return false
  return s.prazo < hoje.toISOString().slice(0, 10)
}

export type IndicadorPareado = { indicador: Indicador; base: { consideradas: number; total: number } }

type CampoPareavel = 'leads' | 'reunioes' | 'contratos' | 'receita_gerada'

/**
 * Soma só as campanhas em que AS DUAS pontas (investimento e o campo) estão informadas.
 * Evita o erro de dividir o investimento de todas as campanhas pelos leads de algumas.
 */
function pareado(
  campanhas: CampanhaPainel[], investimentos: InvestimentoPainel[], campo: CampoPareavel,
  calcular: (investimento: number, metrica: number) => Indicador, rotuloCampo: string,
): IndicadorPareado {
  const pares = campanhas
    .map(c => ({ inv: investimentoDaCampanha(investimentos, c.id).valor, m: c[campo] }))
    .filter((p): p is { inv: number; m: number } => p.inv !== null && p.m !== null)
  const base = { consideradas: pares.length, total: campanhas.length }
  if (pares.length === 0) {
    return { indicador: { disponivel: false, motivo: `nenhuma campanha com investimento e ${rotuloCampo} informados` }, base }
  }
  const inv = pares.reduce((a, p) => a + p.inv, 0)
  const m = pares.reduce((a, p) => a + p.m, 0)
  return { indicador: calcular(inv, m), base }
}

export type Consolidado = {
  investimento: number | null
  funil: Record<'leads' | 'leads_qualificados' | 'reunioes' | 'propostas' | 'contratos', ReturnType<typeof somar>>
  receita: ReturnType<typeof somar>
  indicadores: {
    custoPorLead: IndicadorPareado; custoPorReuniao: IndicadorPareado; cac: IndicadorPareado
    conversao: IndicadorPareado; roas: IndicadorPareado; roi: IndicadorPareado
  }
}

/** Resumo do conjunto de campanhas (já filtrado pela tela). Ausência nunca vira zero. */
export function consolidar(campanhas: CampanhaPainel[], investimentos: InvestimentoPainel[]): Consolidado {
  const ids = new Set(campanhas.map(c => c.id))
  const invs = investimentos.filter(i => i.campanha_id !== null && ids.has(i.campanha_id) && i.situacao !== 'estornado')
  return {
    investimento: invs.length === 0 ? null : invs.reduce((a, i) => a + i.valor, 0),
    funil: {
      leads: somar(campanhas.map(c => c.leads)),
      leads_qualificados: somar(campanhas.map(c => c.leads_qualificados)),
      reunioes: somar(campanhas.map(c => c.reunioes)),
      propostas: somar(campanhas.map(c => c.propostas)),
      contratos: somar(campanhas.map(c => c.contratos)),
    },
    receita: somar(campanhas.map(c => c.receita_gerada)),
    indicadores: {
      custoPorLead: pareado(campanhas, investimentos, 'leads', custoPorLead, 'leads'),
      custoPorReuniao: pareado(campanhas, investimentos, 'reunioes', custoPorReuniao, 'reuniões'),
      cac: pareado(campanhas, investimentos, 'contratos', cacPublicitario, 'contratos'),
      conversao: (() => {
        const pares = campanhas.filter(c => c.leads !== null && c.contratos !== null)
        const base = { consideradas: pares.length, total: campanhas.length }
        if (pares.length === 0) return { indicador: { disponivel: false, motivo: 'nenhuma campanha com leads e contratos informados' } as Indicador, base }
        return { indicador: taxaConversao(pares.reduce((a, c) => a + (c.contratos as number), 0), pares.reduce((a, c) => a + (c.leads as number), 0), 'leads'), base }
      })(),
      roas: pareado(campanhas, investimentos, 'receita_gerada', (inv, rec) => roas(rec, inv), 'receita'),
      roi: pareado(campanhas, investimentos, 'receita_gerada', (inv, rec) => roi(rec, inv), 'receita'),
    },
  }
}
