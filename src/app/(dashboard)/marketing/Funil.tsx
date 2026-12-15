'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { AlertTriangle, Download, Plus, X } from 'lucide-react'
import {
  alertasDoFunil, ETAPAS, ETAPAS_ABERTAS, honorariosRecebidos, MOTIVOS_PERDA, resumoDoFunil,
  ROTULO_ETAPA, ROTULO_INTERACAO, ROTULO_MOTIVO, TIPOS_INTERACAO,
  type CobrancaPaga, type Etapa, type Interacao, type Oportunidade,
} from '@/lib/marketing/funil'
import { paraCsv } from '@/lib/marketing/exportar'
import { formatarBRL, formatarDataHora, formatarDataISO, lerValorBR } from '@/lib/marketing/formato'
import { jsonInit, requisitar } from '@/lib/marketing/cliente-http'
import { BOTAO_PRIMARIO, BOTAO_SECUNDARIO, CARTAO, INPUT_CLASSE, ROTULO_CLASSE } from './visual'
import { baixarCsv } from './baixar'

export type OpcaoSimples = { id: string; nome: string }
export type CampanhaOpcao = { id: string; nome: string; canal_id: string }

export interface FunilProps {
  oportunidades: Oportunidade[]
  interacoes: Interacao[]
  campanhas: CampanhaOpcao[]
  canais: OpcaoSimples[]
  perfis: OpcaoSimples[]
  /** Só sócios recebem a lista de clientes e as cobranças pagas (vínculo e honorários recebidos). */
  clientes: OpcaoSimples[] | null
  cobrancasPagas: CobrancaPaga[] | null
  limites: { dias_lead_sem_contato: number; dias_proposta_sem_retorno: number }
  hoje: Date
}

const nao = <span className="italic text-[var(--color-ink-3)]">Não informado</span>

export default function Funil(props: FunilProps) {
  const { oportunidades, limites, hoje } = props
  const [aberta, setAberta] = useState<Oportunidade | null | undefined>(undefined) // undefined fechado · null nova
  const [filtroResp, setFiltroResp] = useState('')
  const lista = useMemo(() => oportunidades.filter(o => !filtroResp || o.responsavel_id === filtroResp), [oportunidades, filtroResp])
  const resumo = useMemo(() => resumoDoFunil(lista), [lista])
  const alertas = useMemo(() => alertasDoFunil(lista, limites, hoje), [lista, limites, hoje])
  const nomeCanal = (id: string | null) => props.canais.find(c => c.id === id)?.nome ?? null
  const nomeCamp = (id: string | null) => props.campanhas.find(c => c.id === id)?.nome ?? null
  const nomePerfil = (id: string | null) => props.perfis.find(p => p.id === id)?.nome ?? null
  const alertaPor = useMemo(() => new Set(alertas.map(a => a.oportunidadeId)), [alertas])

  function exportar() {
    baixarCsv('funil-comercial.csv', paraCsv([
      { titulo: 'Nome', valor: (o: Oportunidade) => o.nome },
      { titulo: 'Empresa', valor: o => o.empresa },
      { titulo: 'Entrada', valor: o => formatarDataISO(o.data_entrada) },
      { titulo: 'Etapa', valor: o => ROTULO_ETAPA[o.etapa as Etapa] ?? o.etapa },
      { titulo: 'Canal', valor: o => nomeCanal(o.canal_id) },
      { titulo: 'Campanha', valor: o => nomeCamp(o.campanha_id) },
      { titulo: 'Serviço jurídico', valor: o => o.servico_juridico },
      { titulo: 'Responsável', valor: o => nomePerfil(o.responsavel_id) },
      { titulo: 'Honorário estimado', valor: o => o.valor_estimado },
      { titulo: 'Honorário proposto', valor: o => o.valor_proposta },
      { titulo: 'Honorário contratado', valor: o => o.valor_contratado },
      { titulo: 'Motivo da perda', valor: o => (o.motivo_perda ? ROTULO_MOTIVO[o.motivo_perda as keyof typeof ROTULO_MOTIVO] ?? o.motivo_perda : null) },
      { titulo: 'Fechamento', valor: o => (o.data_fechamento ? formatarDataISO(o.data_fechamento) : null) },
    ], lista))
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2 flex-wrap">
          <select className="border border-[var(--color-border)] rounded-xl px-3 py-2 text-xs bg-white" value={filtroResp} onChange={e => setFiltroResp(e.target.value)} aria-label="Filtrar por responsável">
            <option value="">Todos os responsáveis</option>
            {props.perfis.map(p => <option key={p.id} value={p.id}>{p.nome}</option>)}
          </select>
          <span className="text-[12px] text-[var(--color-ink-3)]">
            {resumo.total} oportunidade(s) · {resumo.abertas} em andamento
          </span>
        </div>
        <div className="flex gap-2">
          <button className={BOTAO_SECUNDARIO} onClick={exportar}><Download size={14} /> Exportar CSV</button>
          <button className={BOTAO_PRIMARIO} onClick={() => setAberta(null)}><Plus size={15} /> Nova oportunidade</button>
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Valor rotulo="Honorário estimado (em andamento)" s={resumo.valorEstimadoAberto} />
        <Valor rotulo="Honorário proposto (em andamento)" s={resumo.valorPropostoAberto} />
        <Valor rotulo="Honorário contratado (fechados)" s={resumo.valorContratado} />
        <div className={`${CARTAO} px-4 py-3.5`}>
          <p className="text-[10.5px] font-semibold uppercase tracking-[0.1em] text-[var(--color-ink-3)]">Alertas do funil</p>
          <p className="mt-1.5 text-[22px] font-semibold">{alertas.length}</p>
          <p className="mt-1 text-[11px] text-[var(--color-ink-3)]">contato {limites.dias_lead_sem_contato}d · retorno de proposta {limites.dias_proposta_sem_retorno}d</p>
        </div>
      </div>

      {alertas.length > 0 && (
        <div className={`${CARTAO} px-5 py-4`}>
          <h2 className="flex items-center gap-2 text-[13px] font-semibold"><AlertTriangle size={15} className="text-[var(--color-copper)]" /> Pendências do funil</h2>
          <ul className="mt-2 flex flex-col gap-1.5">
            {alertas.slice(0, 8).map((a, i) => <li key={`${a.oportunidadeId}-${a.tipo}-${i}`} className="text-[12.5px] text-[var(--color-ink-2)] border-l-2 border-[var(--color-copper)] pl-3">{a.mensagem}</li>)}
          </ul>
        </div>
      )}

      <div className="overflow-x-auto pb-2">
        <div className="flex gap-3 min-w-max">
          {ETAPAS.map(etapa => {
            const cartoes = lista.filter(o => o.etapa === etapa)
            return (
              <div key={etapa} className="w-[230px] shrink-0 rounded-2xl bg-[var(--color-surface-warm)] border border-[var(--color-border)] p-2.5">
                <p className="px-1 pb-2 text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--color-ink-2)] flex justify-between">
                  <span>{ROTULO_ETAPA[etapa]}</span><span className="text-[var(--color-ink-3)]">{cartoes.length}</span>
                </p>
                <div className="flex flex-col gap-2">
                  {cartoes.length === 0 && <p className="px-1 text-[11.5px] italic text-[var(--color-ink-3)]">Vazia</p>}
                  {cartoes.map(o => (
                    <button key={o.id} onClick={() => setAberta(o)} className="text-left rounded-xl bg-white border border-[var(--color-border)] px-3 py-2.5 hover:border-[var(--color-copper)] transition-colors">
                      <p className="text-[12.5px] font-semibold text-[var(--color-ink)] flex justify-between gap-2">
                        <span>{o.nome}</span>{alertaPor.has(o.id) && <AlertTriangle size={13} className="text-[var(--color-copper)] shrink-0" aria-label="pendência" />}
                      </p>
                      {o.servico_juridico && <p className="text-[11px] text-[var(--color-ink-3)]">{o.servico_juridico}</p>}
                      <p className="mt-1 text-[11px] text-[var(--color-ink-3)]">
                        {nomeCamp(o.campanha_id) ?? nomeCanal(o.canal_id) ?? 'Origem não informada'}
                      </p>
                      {o.proxima_acao && <p className="mt-1 text-[11px] text-[var(--color-ink-2)]">Próx.: {o.proxima_acao}{o.proxima_acao_data ? ` (${formatarDataISO(o.proxima_acao_data)})` : ''}</p>}
                    </button>
                  ))}
                </div>
              </div>
            )
          })}
        </div>
      </div>

      {aberta !== undefined && <OportunidadeModal {...props} oportunidade={aberta} onFechar={() => setAberta(undefined)} />}
    </div>
  )
}

function Valor({ rotulo, s }: { rotulo: string; s: { valor: number | null; informados: number; ausentes: number } }) {
  return (
    <div className={`${CARTAO} px-4 py-3.5`}>
      <p className="text-[10.5px] font-semibold uppercase tracking-[0.1em] text-[var(--color-ink-3)]">{rotulo}</p>
      <p className="mt-1.5 text-[20px] font-semibold">{s.valor === null ? nao : formatarBRL(s.valor)}</p>
      {s.valor !== null && s.ausentes > 0 && <p className="mt-1 text-[11px] text-[var(--color-ink-3)]">{s.ausentes} sem valor informado</p>}
    </div>
  )
}

function OportunidadeModal(props: FunilProps & { oportunidade: Oportunidade | null; onFechar: () => void }) {
  const { oportunidade: o, canais, campanhas, perfis, clientes, cobrancasPagas, interacoes } = props
  const router = useRouter()
  const [c, setC] = useState({
    nome: o?.nome ?? '', empresa: o?.empresa ?? '', telefone: o?.telefone ?? '', email: o?.email ?? '',
    canal_id: o?.canal_id ?? '', campanha_id: o?.campanha_id ?? '', servico_juridico: o?.servico_juridico ?? '',
    responsavel_id: o?.responsavel_id ?? '', proxima_acao: o?.proxima_acao ?? '', proxima_acao_data: o?.proxima_acao_data ?? '',
    cliente_id: o?.cliente_id ?? '', observacoes: o?.observacoes ?? '',
    valor_estimado: o?.valor_estimado == null ? '' : String(o.valor_estimado).replace('.', ','),
    valor_proposta: o?.valor_proposta == null ? '' : String(o.valor_proposta).replace('.', ','),
    valor_contratado: o?.valor_contratado == null ? '' : String(o.valor_contratado).replace('.', ','),
    probabilidade: o?.probabilidade == null ? '' : String(o.probabilidade),
    etapa: (o?.etapa ?? 'novo_contato') as string, motivo_perda: o?.motivo_perda ?? '', motivo_perda_detalhe: o?.motivo_perda_detalhe ?? '',
  })
  const [erro, setErro] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [tipo, setTipo] = useState<string>('ligacao')
  const [nota, setNota] = useState('')
  const set = (k: string, v: string) => setC(p => ({ ...p, [k]: v }))
  const encerrando = c.etapa === 'contrato_perdido' || c.etapa === 'lead_desqualificado'
  const fechando = c.etapa === 'contrato_fechado'
  const historico = o ? interacoes.filter(i => i.oportunidade_id === o.id) : []
  const recebido = o && cobrancasPagas ? honorariosRecebidos(o, cobrancasPagas) : null

  function valor(txt: string, rotulo: string): number | null | 'erro' {
    const v = lerValorBR(txt)
    if (v === null) return null
    if (Number.isNaN(v) || v < 0) { setErro(`"${rotulo}": digite um valor válido ou deixe vazio.`); return 'erro' }
    return v
  }

  async function salvar() {
    setErro(null)
    const est = valor(c.valor_estimado, 'Honorário estimado'); if (est === 'erro') return
    const prop = valor(c.valor_proposta, 'Honorário proposto'); if (prop === 'erro') return
    const contr = valor(c.valor_contratado, 'Honorário contratado'); if (contr === 'erro') return
    const prob = c.probabilidade.trim() === '' ? null : Number(c.probabilidade)
    if (prob !== null && (!Number.isInteger(prob) || prob < 0 || prob > 100)) { setErro('Probabilidade: um número de 0 a 100.'); return }
    const corpo: Record<string, unknown> = {
      nome: c.nome, empresa: c.empresa || null, telefone: c.telefone || null, email: c.email || null,
      canal_id: c.canal_id || null, campanha_id: c.campanha_id || null, servico_juridico: c.servico_juridico || null,
      responsavel_id: c.responsavel_id || null, proxima_acao: c.proxima_acao || null, proxima_acao_data: c.proxima_acao_data || null,
      observacoes: c.observacoes || null, valor_estimado: est, valor_proposta: prop, valor_contratado: contr, probabilidade: prob,
      etapa: c.etapa,
    }
    if (clientes) corpo.cliente_id = c.cliente_id || null
    if (encerrando) { corpo.motivo_perda = c.motivo_perda; corpo.motivo_perda_detalhe = c.motivo_perda_detalhe || null }
    setOcupado(true)
    try {
      await requisitar(o ? `/api/marketing/oportunidades/${o.id}` : '/api/marketing/oportunidades', jsonInit(o ? 'PATCH' : 'POST', corpo))
      props.onFechar(); router.refresh()
    } catch (e) { setErro(e instanceof Error ? e.message : 'Não foi possível salvar.') } finally { setOcupado(false) }
  }

  async function registrar() {
    if (!o) return
    setErro(null)
    try {
      await requisitar(`/api/marketing/oportunidades/${o.id}/interacoes`, jsonInit('POST', { tipo, descricao: nota }))
      setNota(''); router.refresh()
    } catch (e) { setErro(e instanceof Error ? e.message : 'Não foi possível registrar.') }
  }

  const campanhasDoCanal = campanhas.filter(x => !c.canal_id || x.canal_id === c.canal_id)

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4" role="dialog" aria-modal="true" aria-label={o ? 'Editar oportunidade' : 'Nova oportunidade'}>
      <div className="my-6 w-full max-w-3xl rounded-2xl bg-[var(--color-surface)] border border-[var(--color-border)] shadow-xl">
        <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--color-border)]">
          <h2 className="font-brand text-[22px] font-semibold">{o ? o.nome : 'Nova oportunidade'}</h2>
          <button onClick={props.onFechar} aria-label="Fechar"><X size={18} /></button>
        </div>
        <div className="px-5 py-4 flex flex-col gap-4">
          <div className="grid md:grid-cols-3 gap-3">
            <div className="md:col-span-2"><label className={ROTULO_CLASSE}>Potencial cliente</label><input className={INPUT_CLASSE} value={c.nome} onChange={e => set('nome', e.target.value)} /></div>
            <div><label className={ROTULO_CLASSE}>Empresa</label><input className={INPUT_CLASSE} value={c.empresa} onChange={e => set('empresa', e.target.value)} /></div>
            <div><label className={ROTULO_CLASSE}>Telefone</label><input className={INPUT_CLASSE} value={c.telefone} onChange={e => set('telefone', e.target.value)} /></div>
            <div><label className={ROTULO_CLASSE}>E-mail</label><input className={INPUT_CLASSE} value={c.email} onChange={e => set('email', e.target.value)} /></div>
            <div><label className={ROTULO_CLASSE}>Serviço jurídico</label><input className={INPUT_CLASSE} value={c.servico_juridico} onChange={e => set('servico_juridico', e.target.value)} /></div>
            <div><label className={ROTULO_CLASSE}>Origem (canal)</label>
              <select className={INPUT_CLASSE} value={c.canal_id} onChange={e => { set('canal_id', e.target.value); set('campanha_id', '') }}>
                <option value="">Não informada</option>{canais.map(x => <option key={x.id} value={x.id}>{x.nome}</option>)}
              </select></div>
            <div><label className={ROTULO_CLASSE}>Campanha de origem</label>
              <select className={INPUT_CLASSE} value={c.campanha_id} onChange={e => set('campanha_id', e.target.value)}>
                <option value="">Não informada</option>{campanhasDoCanal.map(x => <option key={x.id} value={x.id}>{x.nome}</option>)}
              </select></div>
            <div><label className={ROTULO_CLASSE}>Responsável</label>
              <select className={INPUT_CLASSE} value={c.responsavel_id} onChange={e => set('responsavel_id', e.target.value)}>
                <option value="">Não definido</option>{perfis.map(x => <option key={x.id} value={x.id}>{x.nome}</option>)}
              </select></div>
          </div>

          <div className="grid md:grid-cols-4 gap-3">
            <div className="md:col-span-2"><label className={ROTULO_CLASSE}>Etapa do funil</label>
              <select className={INPUT_CLASSE} value={c.etapa} onChange={e => set('etapa', e.target.value)}>
                {ETAPAS.map(e => <option key={e} value={e}>{ROTULO_ETAPA[e]}</option>)}
              </select></div>
            <div><label className={ROTULO_CLASSE}>Próxima ação</label><input className={INPUT_CLASSE} value={c.proxima_acao} onChange={e => set('proxima_acao', e.target.value)} /></div>
            <div><label className={ROTULO_CLASSE}>Data da próxima ação</label><input type="date" className={INPUT_CLASSE} value={c.proxima_acao_data} onChange={e => set('proxima_acao_data', e.target.value)} /></div>
          </div>

          {encerrando && (
            <div className="grid md:grid-cols-2 gap-3 rounded-xl border border-[var(--color-copper)]/40 bg-[var(--color-copper-soft)]/30 p-3">
              <div><label className={ROTULO_CLASSE}>Motivo (obrigatório)</label>
                <select className={INPUT_CLASSE} value={c.motivo_perda} onChange={e => set('motivo_perda', e.target.value)}>
                  <option value="">Selecione…</option>{MOTIVOS_PERDA.map(m => <option key={m} value={m}>{ROTULO_MOTIVO[m]}</option>)}
                </select></div>
              <div><label className={ROTULO_CLASSE}>Justificativa {c.motivo_perda === 'outro' ? '(obrigatória)' : '(opcional)'}</label>
                <input className={INPUT_CLASSE} value={c.motivo_perda_detalhe} onChange={e => set('motivo_perda_detalhe', e.target.value)} /></div>
            </div>
          )}

          <div>
            <p className="mb-1.5 text-[11.5px] text-[var(--color-ink-3)]">Honorários: deixe vazio o que ainda não existe. Estimado, proposto e contratado são valores diferentes{fechando ? ' — para fechar, o contratado é obrigatório.' : '.'}</p>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <div><label className={ROTULO_CLASSE}>Estimado (R$)</label><input className={INPUT_CLASSE} inputMode="decimal" value={c.valor_estimado} onChange={e => set('valor_estimado', e.target.value)} /></div>
              <div><label className={ROTULO_CLASSE}>Proposto (R$)</label><input className={INPUT_CLASSE} inputMode="decimal" value={c.valor_proposta} onChange={e => set('valor_proposta', e.target.value)} /></div>
              <div><label className={ROTULO_CLASSE}>Contratado (R$){fechando ? ' *' : ''}</label><input className={INPUT_CLASSE} inputMode="decimal" value={c.valor_contratado} onChange={e => set('valor_contratado', e.target.value)} /></div>
              <div><label className={ROTULO_CLASSE}>Probabilidade (%)</label><input className={INPUT_CLASSE} inputMode="numeric" value={c.probabilidade} onChange={e => set('probabilidade', e.target.value)} /></div>
            </div>
          </div>

          {clientes && (
            <div className="grid md:grid-cols-2 gap-3">
              <div><label className={ROTULO_CLASSE}>Cliente cadastrado (vínculo)</label>
                <select className={INPUT_CLASSE} value={c.cliente_id} onChange={e => set('cliente_id', e.target.value)}>
                  <option value="">Sem vínculo</option>{clientes.map(x => <option key={x.id} value={x.id}>{x.nome}</option>)}
                </select></div>
              {recebido && (
                <div className="rounded-xl bg-white border border-[var(--color-border)] px-3 py-2">
                  <p className={ROTULO_CLASSE}>Honorário recebido</p>
                  <p className="text-[15px] font-semibold">{recebido.valor === null ? nao : formatarBRL(recebido.valor)}</p>
                  <p className="text-[11px] text-[var(--color-ink-3)]">
                    {recebido.criterio === 'nao_fechada' && 'Só existe depois do contrato fechado.'}
                    {recebido.criterio === 'sem_vinculo' && 'Vincule o cliente cadastrado para acompanhar o que foi pago.'}
                    {recebido.criterio === 'cliente' && 'Cobranças pagas do cliente (inclui outros assuntos dele).'}
                    {recebido.criterio === 'contrato' && 'Cobranças pagas deste contrato.'}
                  </p>
                </div>
              )}
            </div>
          )}

          <div><label className={ROTULO_CLASSE}>Observações</label><textarea className={INPUT_CLASSE} rows={2} value={c.observacoes} onChange={e => set('observacoes', e.target.value)} /></div>

          {erro && <p role="alert" className="rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-[12.5px] text-red-700">{erro}</p>}
          <div className="flex justify-end gap-2">
            <button className={BOTAO_SECUNDARIO} onClick={props.onFechar}>Cancelar</button>
            <button className={BOTAO_PRIMARIO} onClick={salvar} disabled={ocupado}>{ocupado ? 'Salvando…' : 'Salvar'}</button>
          </div>

          {o && (
            <div className="border-t border-[var(--color-border)] pt-4">
              <p className="text-[12px] font-semibold">Interações</p>
              <p className="mb-2 text-[11.5px] text-[var(--color-ink-3)]">Registro permanente: não se edita nem se apaga. Entrada em {formatarDataISO(o.data_entrada)}; último contato: {o.ultimo_contato_em ? formatarDataHora(o.ultimo_contato_em) : 'nenhum registrado'}.</p>
              <ul className="flex flex-col gap-1.5">
                {historico.length === 0 && <li className="text-[12.5px] italic text-[var(--color-ink-3)]">Nenhuma interação registrada.</li>}
                {historico.map(i => (
                  <li key={i.id} className="rounded-lg border border-[var(--color-border)] bg-white px-3 py-2 text-[12.5px]">
                    <span className="text-[11px] text-[var(--color-ink-3)]">{ROTULO_INTERACAO[i.tipo as keyof typeof ROTULO_INTERACAO] ?? i.tipo} · {formatarDataHora(i.data_interacao)}</span>
                    <p className="whitespace-pre-wrap">{i.descricao}</p>
                  </li>
                ))}
              </ul>
              <div className="mt-3 grid grid-cols-[140px_1fr_auto] gap-2 items-end">
                <div><label className={ROTULO_CLASSE}>Tipo</label>
                  <select className={INPUT_CLASSE} value={tipo} onChange={e => setTipo(e.target.value)}>{TIPOS_INTERACAO.map(t => <option key={t} value={t}>{ROTULO_INTERACAO[t]}</option>)}</select></div>
                <div><label className={ROTULO_CLASSE}>O que aconteceu</label><input className={INPUT_CLASSE} value={nota} onChange={e => setNota(e.target.value)} /></div>
                <button className={BOTAO_SECUNDARIO} onClick={registrar}>Registrar</button>
              </div>
            </div>
          )}
          <p className="text-[11px] text-[var(--color-ink-3)]">Etapas em andamento: {ETAPAS_ABERTAS.length}. Ao mudar de etapa o sistema guarda a data de entrada e saída de cada uma para medir o tempo em cada fase.</p>
        </div>
      </div>
    </div>
  )
}
