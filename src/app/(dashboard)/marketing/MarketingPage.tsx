'use client'

import { useMemo, useState } from 'react'
import { AlertTriangle, CircleHelp, ClipboardCheck, Inbox } from 'lucide-react'
import type { Campanha, Canal, ConfigMarketing, Historico, Investimento, Orcamento, PerfilMarketing, Resposta, Solicitacao } from '@/lib/marketing/tipos'
import {
  alertasDeCampanhas, consolidar, orcamentoAprovado, situacaoOrcamento,
  solicitacaoEmAtraso, somar, type CampanhaPainel, type IndicadorPareado,
} from '@/lib/marketing/painel'
import { formatarBRL, formatarDataHora, formatarNumero, mesAtual } from '@/lib/marketing/formato'
import { CARTAO } from './visual'
import { AvisoFunil } from './Avisos'
import Campanhas from './Campanhas'
import CanaisOrcamento from './CanaisOrcamento'
import Solicitacoes from './Solicitacoes'
import Auditoria from './Auditoria'
import Funil, { type OpcaoSimples } from './Funil'
import AnaliseFunil from './AnaliseFunil'
import Simulador from './Simulador'
import Analista from './Analista'
import Integracoes from './Integracoes'
import { alertasDeConformidade } from '@/lib/marketing/conformidade'
import type { CobrancaPaga, Interacao, Oportunidade, Passagem } from '@/lib/marketing/funil'

export interface MarketingProps {
  usuarioId: string
  canais: Canal[]
  campanhas: Campanha[]
  investimentos: Investimento[]
  orcamentos: Orcamento[]
  solicitacoes: Solicitacao[]
  respostas: Resposta[]
  config: ConfigMarketing[]
  historico: Historico[]
  perfis: PerfilMarketing[]
  oportunidades: Oportunidade[]
  interacoes: Interacao[]
  passagens: Passagem[]
  clientes: OpcaoSimples[]
  cobrancasPagas: CobrancaPaga[]
  /** false enquanto as tabelas do funil (Fase 2) não existem no banco. */
  funilAtivo: boolean
}

type Aba = 'painel' | 'funil' | 'analise' | 'campanhas' | 'canais' | 'simulador' | 'analista' | 'solicitacoes' | 'integracoes' | 'auditoria'

const ABAS: Array<{ id: Aba; rotulo: string }> = [
  { id: 'painel', rotulo: 'Painel' },
  { id: 'funil', rotulo: 'Funil comercial' },
  { id: 'analise', rotulo: 'Perdas e áreas' },
  { id: 'campanhas', rotulo: 'Campanhas' },
  { id: 'canais', rotulo: 'Canais e orçamento' },
  { id: 'simulador', rotulo: 'Simulador' },
  { id: 'analista', rotulo: 'Analista' },
  { id: 'solicitacoes', rotulo: 'Solicitações' },
  { id: 'integracoes', rotulo: 'Integrações e relatórios' },
  { id: 'auditoria', rotulo: 'Histórico e auditoria' },
]

const SELECT = 'border border-[var(--color-border)] rounded-xl px-3 py-2 text-xs bg-white text-[var(--color-ink-2)] focus:outline-none focus:border-[var(--color-copper)]'

function configDe(config: ConfigMarketing[], chave: string, padrao: number) {
  return config.find(c => c.chave === chave)?.valor ?? padrao
}

/** Mostra "Não informado" (nunca R$ 0) quando não há dado. Zero informado aparece como zero. */
function NaoInformado({ texto = 'Não informado' }: { texto?: string }) {
  return <span className="text-[13px] font-medium italic text-[var(--color-ink-3)]">{texto}</span>
}

function CartaoIndicador({ rotulo, valor, sub, ajuda }: { rotulo: string; valor: React.ReactNode; sub?: string; ajuda?: string }) {
  return (
    <div className={`${CARTAO} px-4 py-3.5`} title={ajuda}>
      <p className="text-[10.5px] font-semibold uppercase tracking-[0.1em] text-[var(--color-ink-3)]">{rotulo}</p>
      <p className="mt-1.5 text-[22px] leading-tight font-semibold text-[var(--color-ink)]">{valor}</p>
      {sub && <p className="mt-1 text-[11px] text-[var(--color-ink-3)]">{sub}</p>}
    </div>
  )
}

function Pareado({ rotulo, dado, formatar, ajuda }: { rotulo: string; dado: IndicadorPareado; formatar: (n: number) => string; ajuda: string }) {
  const { indicador, base } = dado
  const baseTxt = base.total > 0 ? `base: ${base.consideradas} de ${base.total} campanha${base.total > 1 ? 's' : ''}` : undefined
  if (!indicador.disponivel) {
    return <CartaoIndicador rotulo={rotulo} valor={<NaoInformado texto="Indisponível" />} sub={indicador.motivo} ajuda={ajuda} />
  }
  return (
    <CartaoIndicador
      rotulo={rotulo}
      valor={formatar(indicador.valor)}
      sub={`÷ ${formatarNumero(indicador.denominador.valor)} ${indicador.denominador.rotulo} · ${baseTxt ?? ''}`}
      ajuda={`${ajuda}\nFórmula: ${indicador.formula}`}
    />
  )
}

export default function MarketingPage(props: MarketingProps) {
  const { canais, campanhas, investimentos, orcamentos, solicitacoes, config, oportunidades, interacoes, passagens, clientes, cobrancasPagas, perfis, funilAtivo } = props
  const [aba, setAba] = useState<Aba>('painel')
  const [canalId, setCanalId] = useState('')
  const [servico, setServico] = useState('')
  const [hoje] = useState(() => new Date())
  const mes = mesAtual(hoje)

  const limiteDias = configDe(config, 'dias_sem_atualizacao', 7)
  const alertaPct = configDe(config, 'orcamento_alerta_percentual', 80)

  const servicos = useMemo(() => [...new Set(campanhas.map(c => c.servico_juridico).filter((s): s is string => !!s))].sort(), [campanhas])
  const filtradas = useMemo(
    () => campanhas.filter(c => (!canalId || c.canal_id === canalId) && (!servico || c.servico_juridico === servico)),
    [campanhas, canalId, servico],
  )
  const comoPainel = (c: Campanha): CampanhaPainel => c
  const consolidado = useMemo(() => consolidar(filtradas.map(comoPainel), investimentos), [filtradas, investimentos])

  // Mês corrente
  const gastoDoMes = useMemo(() => {
    const doMes = investimentos.filter(i => i.situacao !== 'estornado' && i.data.startsWith(mes.slice(0, 7)) && (!canalId || i.canal_id === canalId))
    return somar(doMes.map(i => i.valor)).valor
  }, [investimentos, mes, canalId])
  const aprovadoMes = useMemo(() => orcamentoAprovado(orcamentos, mes, canalId || null), [orcamentos, mes, canalId])
  const orc = situacaoOrcamento(aprovadoMes, gastoDoMes, alertaPct)

  const porStatus = (s: string) => filtradas.filter(c => c.status === s).length
  const alertas = useMemo(() => [
    ...alertasDeCampanhas(campanhas.map(comoPainel), investimentos, { dias_sem_atualizacao: limiteDias }, hoje),
    ...alertasDeConformidade(campanhas).map(a => ({ ...a, tipo: 'conformidade' as const })),
  ], [campanhas, investimentos, limiteDias, hoje])
  const limitesFunil = { dias_lead_sem_contato: configDe(config, 'dias_lead_sem_contato', 3), dias_proposta_sem_retorno: configDe(config, 'dias_proposta_sem_retorno', 7) }
  const nomeCanal = (id: string) => canais.find(c => c.id === id)?.nome ?? '—'

  const abertas = solicitacoes.filter(s => s.status !== 'respondida' && s.status !== 'concluida')
  const atrasadas = abertas.filter(s => solicitacaoEmAtraso(s, hoje))

  const ultimaAtualizacao = useMemo(() => {
    const datas = campanhas.map(c => c.metricas_atualizadas_em).filter((d): d is string => !!d).sort()
    return datas.length ? datas[datas.length - 1] : null
  }, [campanhas])

  const rotuloOrc: Record<string, { texto: string; cor: string }> = {
    sem_orcamento: { texto: 'Orçamento do mês não aprovado', cor: '#7E8896' },
    sem_gasto_informado: { texto: 'Nenhum gasto informado no mês', cor: '#7E8896' },
    ok: { texto: 'Dentro do orçamento', cor: '#059669' },
    proximo_limite: { texto: `Acima de ${alertaPct}% do orçamento`, cor: '#b45309' },
    ultrapassado: { texto: 'Orçamento ultrapassado', cor: '#dc2626' },
  }

  const porCanal = canais
    .map(canal => {
      const cs = campanhas.filter(c => c.canal_id === canal.id)
      const cons = consolidar(cs.map(comoPainel), investimentos)
      return { canal, qtd: cs.length, cons }
    })
    .filter(l => l.qtd > 0 || l.canal.situacao !== 'em_analise')

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="font-brand text-[30px] font-semibold text-[var(--color-ink)] leading-none">Marketing & Inteligência Comercial</h1>
        <p className="mt-2 text-[12.5px] text-[var(--color-ink-3)]">
          Do investimento à contratação. Último resultado registrado: {ultimaAtualizacao ? formatarDataHora(ultimaAtualizacao) : 'nenhum ainda'}.
        </p>
      </div>

      <div className="flex gap-1.5 flex-wrap border-b border-[var(--color-border)]">
        {ABAS.map(a => (
          <button
            key={a.id}
            onClick={() => setAba(a.id)}
            className={`px-3.5 py-2 text-[13px] font-medium -mb-px border-b-2 transition-colors ${aba === a.id ? 'border-[var(--color-copper)] text-[var(--color-ink)]' : 'border-transparent text-[var(--color-ink-3)] hover:text-[var(--color-ink-2)]'}`}
          >
            {a.rotulo}
            {a.id === 'solicitacoes' && abertas.length > 0 && <span className="ml-1.5 rounded-full bg-[var(--color-copper-soft)] px-1.5 py-0.5 text-[10.5px] text-[var(--color-copper-hover)]">{abertas.length}</span>}
          </button>
        ))}
      </div>

      {aba === 'painel' && (
        <div className="flex flex-col gap-5">
          <div className="flex gap-2 flex-wrap items-center">
            <select className={SELECT} value={canalId} onChange={e => setCanalId(e.target.value)} aria-label="Filtrar por canal">
              <option value="">Todos os canais</option>
              {canais.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
            </select>
            <select className={SELECT} value={servico} onChange={e => setServico(e.target.value)} aria-label="Filtrar por serviço jurídico">
              <option value="">Todos os serviços</option>
              {servicos.map(s => <option key={s} value={s}>{s}</option>)}
            </select>
            <span className="text-[11.5px] text-[var(--color-ink-3)]">Filtro por período ainda não existe: os números somam todo o histórico informado.</span>
          </div>

          {campanhas.length === 0 && (
            <div className={`${CARTAO} px-5 py-4 flex gap-3 items-start`}>
              <CircleHelp size={18} className="mt-0.5 text-[var(--color-copper)] shrink-0" />
              <p className="text-[13px] text-[var(--color-ink-2)]">
                Ainda não há campanhas cadastradas. Enquanto isso, os indicadores aparecem como <strong>“Não informado”</strong>, nunca como zero.
                Comece em <button className="underline" onClick={() => setAba('campanhas')}>Campanhas</button> e em <button className="underline" onClick={() => setAba('canais')}>Canais e orçamento</button>.
              </p>
            </div>
          )}

          {/* Orçamento do mês */}
          <div className={`${CARTAO} px-5 py-4`}>
            <div className="flex items-baseline justify-between gap-3 flex-wrap">
              <p className="text-[10.5px] font-semibold uppercase tracking-[0.1em] text-[var(--color-ink-3)]">Orçamento de {mes.slice(5, 7)}/{mes.slice(0, 4)}</p>
              <span className="text-[12px] font-medium" style={{ color: rotuloOrc[orc.situacao].cor }}>{rotuloOrc[orc.situacao].texto}</span>
            </div>
            <div className="mt-3 grid grid-cols-2 md:grid-cols-4 gap-4">
              <div><p className="text-[11px] text-[var(--color-ink-3)]">Aprovado</p><p className="text-[18px] font-semibold">{aprovadoMes === null ? <NaoInformado texto="Não aprovado" /> : formatarBRL(aprovadoMes)}</p></div>
              <div><p className="text-[11px] text-[var(--color-ink-3)]">Utilizado</p><p className="text-[18px] font-semibold">{gastoDoMes === null ? <NaoInformado /> : formatarBRL(gastoDoMes)}</p></div>
              <div><p className="text-[11px] text-[var(--color-ink-3)]">Saldo</p><p className="text-[18px] font-semibold">{orc.saldo === null ? <NaoInformado texto="—" /> : formatarBRL(orc.saldo)}</p></div>
              <div><p className="text-[11px] text-[var(--color-ink-3)]">Utilizado do aprovado</p><p className="text-[18px] font-semibold">{orc.percentual === null || !Number.isFinite(orc.percentual) ? <NaoInformado texto="—" /> : `${formatarNumero(orc.percentual)}%`}</p></div>
            </div>
          </div>

          {/* Campanhas por situação */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <CartaoIndicador rotulo="Campanhas ativas" valor={campanhas.length ? porStatus('ativa') : <NaoInformado texto="Nenhuma cadastrada" />} />
            <CartaoIndicador rotulo="Pausadas" valor={campanhas.length ? porStatus('pausada') : '—'} />
            <CartaoIndicador rotulo="Encerradas" valor={campanhas.length ? porStatus('encerrada') : '—'} />
            <CartaoIndicador rotulo="Aguardando informações" valor={campanhas.length ? porStatus('aguardando_informacoes') : '—'} />
          </div>

          {/* Funil e dinheiro */}
          <div>
            <h2 className="mb-2 text-[13px] font-semibold text-[var(--color-ink)]">Funil (somando as campanhas filtradas)</h2>
            <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
              {([
                ['Contatos / leads', consolidado.funil.leads],
                ['Leads qualificados', consolidado.funil.leads_qualificados],
                ['Reuniões', consolidado.funil.reunioes],
                ['Propostas', consolidado.funil.propostas],
                ['Contratos', consolidado.funil.contratos],
              ] as const).map(([rotulo, s]) => (
                <CartaoIndicador
                  key={rotulo}
                  rotulo={rotulo}
                  valor={s.valor === null ? <NaoInformado /> : formatarNumero(s.valor)}
                  sub={s.ausentes > 0 && s.valor !== null ? `${s.ausentes} campanha(s) sem esta informação` : undefined}
                />
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
            <CartaoIndicador rotulo="Investimento (campanhas filtradas)" valor={consolidado.investimento === null ? <NaoInformado /> : formatarBRL(consolidado.investimento)} />
            <CartaoIndicador rotulo="Receita atribuída" valor={consolidado.receita.valor === null ? <NaoInformado /> : formatarBRL(consolidado.receita.valor)} sub={consolidado.receita.ausentes > 0 && consolidado.receita.valor !== null ? `${consolidado.receita.ausentes} campanha(s) sem receita informada` : undefined} />
            <Pareado rotulo="Taxa de conversão" dado={consolidado.indicadores.conversao} formatar={n => `${formatarNumero(n)}%`} ajuda="Contratos fechados ÷ leads" />
            <Pareado rotulo="Custo por lead" dado={consolidado.indicadores.custoPorLead} formatar={formatarBRL} ajuda="Investimento ÷ leads" />
            <Pareado rotulo="Custo por reunião" dado={consolidado.indicadores.custoPorReuniao} formatar={formatarBRL} ajuda="Investimento ÷ reuniões" />
            <Pareado rotulo="CAC publicitário" dado={consolidado.indicadores.cac} formatar={formatarBRL} ajuda="Investimento publicitário ÷ clientes adquiridos (contratos)" />
            <Pareado rotulo="ROAS" dado={consolidado.indicadores.roas} formatar={n => `${formatarNumero(n)}×`} ajuda="Receita atribuída ÷ investimento publicitário" />
            <Pareado rotulo="ROI" dado={consolidado.indicadores.roi} formatar={n => `${formatarNumero(n)}%`} ajuda="(Receita − custo) ÷ custo, sobre o investimento informado" />
          </div>

          {/* Por canal */}
          <div className={`${CARTAO} overflow-x-auto`}>
            <table className="w-full text-[12.5px]">
              <thead>
                <tr className="text-left text-[10.5px] uppercase tracking-[0.08em] text-[var(--color-ink-3)] border-b border-[var(--color-border)]">
                  <th className="px-4 py-2.5">Canal</th><th className="px-3 py-2.5">Campanhas</th><th className="px-3 py-2.5">Investimento</th>
                  <th className="px-3 py-2.5">Leads</th><th className="px-3 py-2.5">Contratos</th><th className="px-3 py-2.5">Receita</th>
                </tr>
              </thead>
              <tbody>
                {porCanal.length === 0 && <tr><td colSpan={6} className="px-4 py-5 text-center text-[var(--color-ink-3)]">Nenhum canal com campanha ou em uso ainda.</td></tr>}
                {porCanal.map(({ canal, qtd, cons }) => (
                  <tr key={canal.id} className="border-b border-[var(--color-border)] last:border-0">
                    <td className="px-4 py-2.5 font-medium">{canal.nome}</td>
                    <td className="px-3 py-2.5">{qtd}</td>
                    <td className="px-3 py-2.5">{cons.investimento === null ? <NaoInformado /> : formatarBRL(cons.investimento)}</td>
                    <td className="px-3 py-2.5">{cons.funil.leads.valor === null ? <NaoInformado /> : formatarNumero(cons.funil.leads.valor)}</td>
                    <td className="px-3 py-2.5">{cons.funil.contratos.valor === null ? <NaoInformado /> : formatarNumero(cons.funil.contratos.valor)}</td>
                    <td className="px-3 py-2.5">{cons.receita.valor === null ? <NaoInformado /> : formatarBRL(cons.receita.valor)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Pendências */}
          <div className="grid md:grid-cols-2 gap-4">
            <div className={`${CARTAO} px-5 py-4`}>
              <h2 className="flex items-center gap-2 text-[13px] font-semibold text-[var(--color-ink)]"><AlertTriangle size={15} className="text-[var(--color-copper)]" /> Alertas ({alertas.length})</h2>
              <p className="mt-0.5 text-[11px] text-[var(--color-ink-3)]">Fatos observados nos dados. Limite de atualização: {limiteDias} dias.</p>
              {alertas.length === 0
                ? <p className="mt-3 text-[12.5px] text-[var(--color-ink-3)]">Nenhum alerta no momento.</p>
                : <ul className="mt-3 flex flex-col gap-2">{alertas.map((a, i) => <li key={`${a.campanhaId}-${a.tipo}-${i}`} className="text-[12.5px] text-[var(--color-ink-2)] border-l-2 border-[var(--color-copper)] pl-3">{a.mensagem}</li>)}</ul>}
            </div>
            <div className={`${CARTAO} px-5 py-4`}>
              <h2 className="flex items-center gap-2 text-[13px] font-semibold text-[var(--color-ink)]"><Inbox size={15} className="text-[var(--color-copper)]" /> Solicitações não respondidas ({abertas.length})</h2>
              <p className="mt-0.5 text-[11px] text-[var(--color-ink-3)]">{atrasadas.length} com prazo vencido.</p>
              {abertas.length === 0
                ? <p className="mt-3 text-[12.5px] text-[var(--color-ink-3)]">Nada pendente.</p>
                : <ul className="mt-3 flex flex-col gap-2">{abertas.slice(0, 6).map(s => (
                    <li key={s.id} className="text-[12.5px] text-[var(--color-ink-2)] flex justify-between gap-2">
                      <span>{s.assunto}</span>
                      {solicitacaoEmAtraso(s, hoje) && <span className="text-red-600 shrink-0">em atraso</span>}
                    </li>
                  ))}</ul>}
            </div>
          </div>

          <div className={`${CARTAO} px-5 py-3.5 flex gap-3 items-start`}>
            <ClipboardCheck size={16} className="mt-0.5 text-[var(--color-copper)] shrink-0" />
            <p className="text-[11.5px] leading-relaxed text-[var(--color-ink-3)]">
              Como ler: <strong>“Não informado”</strong> significa que ninguém registrou o dado; <strong>zero</strong> só aparece quando alguém registrou zero.
              Taxas e custos usam apenas campanhas com as duas pontas informadas e mostram a base (“x de y campanhas”) e o denominador.
              Honorários contratados vêm do funil comercial; os recebidos vêm das cobranças pagas do cliente vinculado.
            </p>
          </div>
        </div>
      )}

      {(aba === 'funil' || aba === 'analise') && !funilAtivo && <AvisoFunil />}
      {aba === 'funil' && funilAtivo && (
        <Funil
          oportunidades={oportunidades} interacoes={interacoes}
          campanhas={campanhas.map(c => ({ id: c.id, nome: c.nome, canal_id: c.canal_id }))}
          canais={canais.map(c => ({ id: c.id, nome: c.nome }))} perfis={perfis}
          clientes={clientes} cobrancasPagas={cobrancasPagas} limites={limitesFunil} hoje={hoje}
        />
      )}
      {aba === 'analise' && funilAtivo && <AnaliseFunil oportunidades={oportunidades} passagens={passagens} cobrancasPagas={cobrancasPagas} />}
      {aba === 'simulador' && <Simulador canais={canais} campanhas={campanhas} investimentos={investimentos} />}
      {aba === 'analista' && <Analista campanhas={campanhas.map(comoPainel)} investimentos={investimentos} oportunidades={oportunidades} hoje={hoje} />}
      {aba === 'integracoes' && <Integracoes canais={canais} campanhas={campanhas} investimentos={investimentos} />}
      {aba === 'campanhas' && <Campanhas {...props} nomeCanal={nomeCanal} hoje={hoje} />}
      {aba === 'canais' && <CanaisOrcamento {...props} mes={mes} />}
      {aba === 'solicitacoes' && <Solicitacoes {...props} hoje={hoje} />}
      {aba === 'auditoria' && <Auditoria {...props} />}
    </div>
  )
}
