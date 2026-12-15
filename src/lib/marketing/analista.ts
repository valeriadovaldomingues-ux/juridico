import { alertasDoFunil, perdasPorMotivo, ROTULO_MOTIVO, type MotivoPerda, type Oportunidade } from './funil'
import { formatarBRL } from './formato'
import { type CampanhaPainel, type InvestimentoPainel } from './painel'

// ─────────────────────────────────────────────────────────────────────────────
// Analista Estratégico PEDV (Fase 3) — por REGRAS, sem IA externa e sem enviar dado nenhum
// para fora do sistema. Separa o que é FATO (conta direta nos dados), HIPÓTESE (padrão que
// pede verificação, nunca prova de causa) e RECOMENDAÇÃO (só conferência de dados e de
// processo). Nunca sugere mexer em verba: orçamento é decisão dos sócios. Cada achado traz
// a evidência de onde saiu. Sem amostra suficiente, declara o limite em vez de concluir.
// ─────────────────────────────────────────────────────────────────────────────

export const AMOSTRA_MINIMA = 10
const MINIMO_PERDAS_PARA_HIPOTESE = 5
const LIMIAR_MOTIVO_DOMINANTE = 40

export type Achado = { tipo: 'fato' | 'hipotese' | 'recomendacao'; texto: string; evidencia: string }
export type Analise = { achados: Achado[]; limites: string[] }

export function analisar(entrada: {
  campanhas: CampanhaPainel[]
  investimentos: InvestimentoPainel[]
  oportunidades: Oportunidade[]
  hoje: Date
}): Analise {
  const { campanhas, investimentos, oportunidades, hoje } = entrada
  const fatos: Achado[] = []
  const hipoteses: Achado[] = []
  const recomendacoes: Achado[] = []
  const limites: string[] = []

  if (campanhas.length === 0 && investimentos.length === 0 && oportunidades.length === 0) {
    return { achados: [], limites: ['Nenhum dado informado ainda: não há o que analisar.'] }
  }

  // Campanhas ativas sem nenhum resultado registrado
  const semResultado = campanhas.filter(c => c.status === 'ativa' && !c.metricas_atualizadas_em)
  for (const c of semResultado) {
    fatos.push({ tipo: 'fato', texto: `"${c.nome}" está ativa e nenhum resultado foi registrado até agora.`, evidencia: 'Cadastro da campanha: sem data de atualização de resultados.' })
  }
  if (semResultado.length > 0) {
    recomendacoes.push({ tipo: 'recomendacao', texto: `Registrar os resultados de ${semResultado.length} campanha(s) ativa(s), para que os indicadores possam ser calculados.`, evidencia: 'Indicadores como custo por lead dependem de resultados informados.' })
  }

  // Investimento informado e lançamentos não validados
  const vigentes = investimentos.filter(i => i.situacao !== 'estornado')
  if (vigentes.length > 0) {
    const total = vigentes.reduce((a, i) => a + i.valor, 0)
    fatos.push({ tipo: 'fato', texto: `Investimento informado até agora: ${formatarBRL(total)} em ${vigentes.length} lançamento(s), descontados os estornos.`, evidencia: 'Soma dos lançamentos de investimento não estornados.' })
  }
  const pendentes = vigentes.filter(i => i.situacao === 'informado')
  if (pendentes.length > 0) {
    fatos.push({ tipo: 'fato', texto: `${pendentes.length} lançamento(s) de investimento ainda não validado(s) pelo financeiro.`, evidencia: 'Situação "informado" nos lançamentos (não "validado").' })
    recomendacoes.push({ tipo: 'recomendacao', texto: `Conferir com o financeiro e validar os ${pendentes.length} lançamento(s) pendente(s).`, evidencia: 'Lançamento só vira dado conferido depois da validação.' })
  }

  // Funil: atrasos de contato e de retorno
  const alertas = alertasDoFunil(oportunidades, { dias_lead_sem_contato: 3, dias_proposta_sem_retorno: 7 }, hoje)
  if (alertas.length > 0) {
    fatos.push({ tipo: 'fato', texto: `${alertas.length} oportunidade(s) do funil com contato, retorno ou próxima ação além do prazo.`, evidencia: 'Datas de entrada, de etapa, de último contato e de próxima ação registradas no funil.' })
    recomendacoes.push({ tipo: 'recomendacao', texto: 'Revisar essas oportunidades no funil e registrar o próximo contato de cada uma.', evidencia: 'Oportunidades sem registro recente não permitem medir conversão com confiança.' })
  }

  // Perdas
  const perdas = perdasPorMotivo(oportunidades)
  const decididos = oportunidades.filter(o => o.etapa === 'contrato_fechado' || o.etapa === 'contrato_perdido').length
  if (perdas.total > 0) {
    const topo = perdas.motivos[0]
    const rotulo = ROTULO_MOTIVO[topo.motivo as MotivoPerda] ?? topo.motivo
    fatos.push({ tipo: 'fato', texto: `Entre ${perdas.total} negócios perdidos ou desqualificados, ${topo.quantidade} de ${perdas.total} registram "${rotulo}" como motivo.`, evidencia: 'Motivos informados pelo comercial ao encerrar cada oportunidade.' })

    if (decididos >= AMOSTRA_MINIMA && perdas.total >= MINIMO_PERDAS_PARA_HIPOTESE && topo.percentual >= LIMIAR_MOTIVO_DOMINANTE && topo.motivo !== 'sem_motivo') {
      hipoteses.push({ tipo: 'hipotese', texto: `Hipótese (não comprovada): "${rotulo}" pode estar pesando nas perdas, pois aparece em ${topo.quantidade} de ${perdas.total} registros.`, evidencia: 'Frequência do motivo no funil. O motivo é declarado por quem atende e não prova a causa.' })
      recomendacoes.push({ tipo: 'recomendacao', texto: `Verificar a hipótese lendo as oportunidades perdidas por "${rotulo}" antes de qualquer mudança de rumo.`, evidencia: 'A hipótese só vale depois de conferida caso a caso.' })
    }
  }
  if (oportunidades.length > 0 && decididos < AMOSTRA_MINIMA) {
    limites.push(`Há ${decididos} negócio(s) decidido(s) (fechados ou perdidos). Com menos de ${AMOSTRA_MINIMA}, conclusões sobre conversão e perdas seriam especulação.`)
  }

  return { achados: [...fatos, ...hipoteses, ...recomendacoes], limites }
}
