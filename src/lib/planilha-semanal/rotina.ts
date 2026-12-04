// Rotina semanal "Analisar tramitação" → PLANILHA SEMANAL (um PASSO por chamada, retomável).
//
// Toda segunda-feira: relê as três listas da agenda pedvprazos@gmail.com (só leitura), consulta cada processo no DJEN,
// agrupa as publicações novas por processo e grava um registro por processo na PLANILHA SEMANAL, informando se e quando o
// processo passou pela PLANILHA DIÁRIA. O estado fica no banco: se a execução for interrompida (limite de tempo, queda do
// DJEN), a chamada seguinte continua só do que faltou. Modo 'simulacao' faz tudo menos escrever nos cartões.

import { criarLeitorAgenda, googleAgendaConfigurado } from '@/lib/google/calendar'
import type { PassagemDiaria } from './cartao'
import { comentarioFalha, comentarioRegistro, idsDoMarcador, marcadorFalha, marcadorPublicacoes, tituloFalha, tituloRegistro } from './cartao'
import { escolherDestino, type Destino } from './destino'
import { consultarProcesso, type ResultadoConsulta } from './djen'
import { coberturaCompleta, diaDoRegistro } from './historico'
import { deveInterromper, planejarRegistros, type ResultadoProcesso } from './planejar'
import { calcularJanelas, erroSeguro, extrairProcessos, hojeBrasilia, normalizarTexto, segundaDaLista, TITULOS_LISTAS, type Janelas } from './util'
import { digitosCnj } from '@/lib/ingest/planilha-diaria'

type Db = { from: (t: string) => any }  // eslint-disable-line @typescript-eslint/no-explicit-any

export type Modo = 'simulacao' | 'real'
export type Status = 'consultando' | 'registrando' | 'concluida' | 'bloqueada' | 'erro'

export interface OpcoesRotina {
  modo: Modo
  /** segunda-feira da lista (AAAA-MM-DD); padrão: a segunda-feira mais recente */
  dataLista?: string
  /** só simulação: descarta a simulação anterior desta data e recomeça */
  reiniciar?: boolean
  agora?: Date
  /** tempo máximo de trabalho desta chamada (a Vercel corta em 300 s) */
  orcamentoMs?: number
  diasUteisPrazo?: number
  concorrencia?: number
  intervaloMs?: number
  // Pontos de injeção (testes)
  lerProcessos?: (dataLista: string) => Promise<{ processos: string[]; faltando: string[] } | { erro: string }>
  consultar?: (cnj: string, inicio: string, fim: string, limiteAte: number) => Promise<ResultadoConsulta>
  destino?: Destino | { erro: string }
  dormir?: (ms: number) => Promise<void>
}

export interface Resposta {
  ok: boolean
  status: Status | 'em_andamento_em_outra_chamada'
  /** true = chame de novo para continuar (a rotina ainda tem trabalho) */
  continuar: boolean
  modo: Modo
  dataLista?: string
  progresso?: { total: number; consultados: number; pendentes: number }
  resumo?: Resumo
  erro?: string
}

export interface Resumo {
  processos: number
  consultasConcluidas: number
  falhasDefinitivas: number
  publicacoesNovas: number
  registrosGerados: number
  registrosPrevistos: number
  alertasGerados: number
  alertasPrevistos: number
  jaTratadas: number
  marcoInicial: number
  destino: string
  janelas: Janelas & { primeiraRodada: boolean }
  avisos: string[]
  previstos?: Array<{ tipo: 'publicacao' | 'falha' | 'bloqueio'; cnj: string; titulo: string; comentario: string }>
}

const dormirPadrao = (ms: number) => new Promise<void>(r => setTimeout(r, ms))

export async function lerProcessosDaAgenda(dataLista: string): Promise<{ processos: string[]; faltando: string[] } | { erro: string }> {
  if (!googleAgendaConfigurado()) return { erro: 'GOOGLE_CALENDAR_SA_JSON não configurada: não há como ler a agenda.' }
  try {
    const eventos = await criarLeitorAgenda().eventosDoDia(dataLista)
    const esperados = new Map(TITULOS_LISTAS.map(t => [normalizarTexto(t), t]))
    const achados = eventos.filter(e => esperados.has(normalizarTexto(e.summary)))
    const presentes = new Set(achados.map(e => normalizarTexto(e.summary)))
    const faltando = [...esperados.entries()].filter(([k]) => !presentes.has(k)).map(([, v]) => v)
    const processos = [...new Set(achados.flatMap(e => extrairProcessos(e.description)))].sort()
    return { processos, faltando }
  } catch (e) { return { erro: erroSeguro(e) } }
}

const falha = (modo: Modo, erro: string, dataLista?: string, status: Status = 'erro'): Resposta => ({ ok: false, status, continuar: false, modo, dataLista, erro })

export async function executarPasso(db: Db, op: OpcoesRotina): Promise<Resposta> {
  const t0 = Date.now()
  const agora = op.agora ?? new Date()
  const limiteAte = t0 + (op.orcamentoMs ?? 230_000)
  const hoje = hojeBrasilia(agora)
  const dataLista = op.dataLista ?? segundaDaLista(hoje)
  const { modo } = op
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dataLista)) return falha(modo, 'Data da lista inválida (use AAAA-MM-DD).')

  if (op.reiniciar && modo === 'simulacao') await db.from('planilha_semanal_execucoes').delete().eq('data_lista', dataLista).eq('modo', 'simulacao')

  // ── 1. A rodada: acha ou cria ──────────────────────────────────────────────────────────────────────────────────────
  let { data: ex } = await db.from('planilha_semanal_execucoes').select('*').eq('data_lista', dataLista).eq('modo', modo).maybeSingle()
  if (ex?.status === 'concluida') return { ok: true, status: 'concluida', continuar: false, modo, dataLista, resumo: ex.resumo }
  const destino = op.destino ?? await escolherDestino(db)
  if ('erro' in destino) return falha(modo, destino.erro, dataLista)

  if (!ex) {
    const lida = await (op.lerProcessos ?? lerProcessosDaAgenda)(dataLista)
    if ('erro' in lida) return falha(modo, lida.erro, dataLista)
    if (lida.faltando.length) return falha(modo, `Não encontrei na agenda, em ${dataLista}: ${lida.faltando.join('; ')}. Nada foi consultado nem criado.`, dataLista)
    if (!lida.processos.length) return falha(modo, 'As três listas foram encontradas, mas nenhum número de processo (padrão CNJ) foi extraído.', dataLista)

    const { data: anteriores } = await db.from('planilha_semanal_execucoes').select('janelas').eq('modo', 'real').eq('status', 'concluida').order('data_lista', { ascending: true })
    const primeiraRodada = !(anteriores?.length)
    const marco: string | null = primeiraRodada ? null : (anteriores[0].janelas?.criacao?.inicio ?? null)
    const janelas = { ...calcularJanelas(dataLista, hoje, primeiraRodada, marco), primeiraRodada, marco }
    const { data: criada, error } = await db.from('planilha_semanal_execucoes')
      .insert({ data_lista: dataLista, modo, destino: destino.nome, processos: lida.processos, janelas, status: 'consultando' }).select('*').single()
    if (error) return falha(modo, `Não foi possível criar a rodada: ${error.message}`, dataLista)
    ex = criada
  }

  // ── 2. Trava (uma chamada por vez trabalha na rodada) ──────────────────────────────────────────────────────────────
  const travaAte = new Date(Date.now() + 6 * 60_000).toISOString()
  const { data: travou } = await db.from('planilha_semanal_execucoes').update({ trava_ate: travaAte, atualizada_em: new Date().toISOString() })
    .eq('id', ex.id).or(`trava_ate.is.null,trava_ate.lt.${new Date().toISOString()}`).select('id')
  if (!travou?.length) return { ok: true, status: 'em_andamento_em_outra_chamada', continuar: true, modo, dataLista }

  const salvar = async (campos: Record<string, unknown>) => {
    const { error } = await db.from('planilha_semanal_execucoes').update({ ...campos, atualizada_em: new Date().toISOString() }).eq('id', ex.id)
    if (error) throw new Error(`Não foi possível salvar o estado: ${error.message}`)
  }
  try {
    const processos: string[] = ex.processos
    const janelas: Janelas & { primeiraRodada: boolean } = ex.janelas
    const resultados: Record<string, ResultadoProcesso> = { ...(ex.resultados ?? {}) }
    const dormir = op.dormir ?? dormirPadrao

    // ── 3. Consultas ao DJEN (poucas simultâneas, com intervalo, retomáveis) ──────────────────────────────────────────
    let bloqueada: string | null = null
    const pendentes = processos.filter(c => !resultados[c])
    if (pendentes.length) {
      if (ex.status !== 'consultando') await salvar({ status: 'consultando', erro: null })
      const intervalo = op.intervaloMs ?? 800
      const consultar = op.consultar ?? ((cnj, ini, fim, lim) => consultarProcesso(cnj, ini, fim, { limiteAte: lim }))
      let proximo = 0
      const recentes: Array<{ erro: string | null }> = []
      let fila = [...pendentes]
      let desdeSalvar = 0
      const trabalhador = async () => {
        while (fila.length && !bloqueada && Date.now() < limiteAte - 20_000) {
          const cnj = fila.shift()!
          const quando = Math.max(Date.now(), proximo); proximo = quando + intervalo
          if (quando > Date.now()) await dormir(quando - Date.now())
          const r = await consultar(cnj, janelas.consulta.inicio, janelas.consulta.fim, limiteAte - 5_000)
          if (r.interrompida) { fila = []; return }                 // sem tempo: continua na próxima chamada
          recentes.push({ erro: r.erro })
          if (deveInterromper(recentes)) { bloqueada = r.bloqueio ? 'O DJEN está recusando as consultas deste servidor (HTTP 403).' : 'O DJEN falhou em várias consultas seguidas.'; return }
          resultados[cnj] = { publicacoes: r.publicacoes, erro: r.erro, tentativas: r.tentativas }
          if (++desdeSalvar % 10 === 0) await salvar({ resultados, trava_ate: new Date(Date.now() + 6 * 60_000).toISOString() })
        }
      }
      await Promise.all(Array.from({ length: Math.max(1, op.concorrencia ?? 2) }, trabalhador))
      if (bloqueada) {
        // As falhas da sequência que disparou o disjuntor voltam a ficar pendentes (serão consultadas de novo).
        for (const c of Object.keys(resultados)) if (resultados[c].erro && !resultados[c].falhaRegistrada) delete resultados[c]
      }
      await salvar({ resultados })
    }

    const consultados = processos.filter(c => resultados[c]).length
    const progresso = { total: processos.length, consultados, pendentes: processos.length - consultados }

    if (bloqueada) {
      const previstos: NonNullable<Resumo['previstos']> = []
      await alertaBloqueio(destino, modo, dataLista, bloqueada, progresso, previstos, agora)
      await salvar({ status: 'bloqueada', erro: bloqueada })
      return { ok: false, status: 'bloqueada', continuar: false, modo, dataLista, progresso, erro: `${bloqueada} Consultas feitas até aqui: ${consultados}/${processos.length}. Nada foi tratado como "sem publicação"; a rodada pode ser retomada depois.` }
    }
    if (progresso.pendentes > 0) return { ok: true, status: 'consultando', continuar: true, modo, dataLista, progresso }

    // ── 4. Registros ───────────────────────────────────────────────────────────────────────────────────────────────────
    if (ex.status !== 'registrando') await salvar({ status: 'registrando' })
    const r = await registrar({ db, destino, modo, dataLista, janelas, resultados, execucaoId: ex.id, agora, diasUteis: op.diasUteisPrazo ?? 5, limiteAte, salvarResultados: () => salvar({ resultados }) })
    r.resumo.processos = processos.length
    if (r.pendentesDeEscrita) return { ok: false, status: 'registrando', continuar: false, modo, dataLista, progresso, erro: r.pendentesDeEscrita, resumo: r.resumo }
    if (r.semTempo) return { ok: true, status: 'registrando', continuar: true, modo, dataLista, progresso }
    await salvar({ status: 'concluida', resumo: r.resumo, concluida_em: new Date().toISOString(), trava_ate: null })
    return { ok: true, status: 'concluida', continuar: false, modo, dataLista, progresso, resumo: r.resumo }
  } catch (e) {
    const msg = erroSeguro(e)
    await db.from('planilha_semanal_execucoes').update({ erro: msg, atualizada_em: new Date().toISOString() }).eq('id', ex.id)
    return falha(modo, msg, dataLista, ex.status)
  } finally {
    await db.from('planilha_semanal_execucoes').update({ trava_ate: null }).eq('id', ex.id)
  }
}

async function alertaBloqueio(destino: Destino, modo: Modo, dataLista: string, motivo: string, progresso: { total: number; consultados: number }, previstos: NonNullable<Resumo['previstos']>, agora: Date) {
  const titulo = `🚨 CONSULTA AO DJEN INTERROMPIDA | PLANILHA SEMANAL | ${dataLista.split('-').reverse().join('/')}`
  const comentario = [
    '🚨 **A CONSULTA SEMANAL AO DJEN FOI INTERROMPIDA**', '',
    `**Motivo:** ${motivo}`, `**Processos consultados antes da interrupção:** ${progresso.consultados} de ${progresso.total}`, '',
    '**Consulta inconclusiva não significa ausência de publicação.** Nenhum processo pendente foi tratado como "sem publicação".',
    'A rotina continua de onde parou na próxima chamada; se o bloqueio persistir, a conferência deve ser feita manualmente.',
    `_Gerado em ${agora.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' })}._`,
  ].join('\n')
  const marcador = `AUTOMACAO_BLOQUEIO=${dataLista}`
  if (modo === 'simulacao') { previstos.push({ tipo: 'bloqueio', cnj: '-', titulo, comentario }); return }
  try {
    if ((await destino.existentes()).some(e => e.descricao.includes(marcador))) return
    await destino.criar({ titulo, marcador, comentario })
  } catch { /* o resumo da rodada já registra o bloqueio */ }
}

interface EntradaRegistrar {
  db: Db; destino: Destino; modo: Modo; dataLista: string; janelas: Janelas & { primeiraRodada: boolean }
  resultados: Record<string, ResultadoProcesso>; execucaoId: string; agora: Date; diasUteis: number; limiteAte: number
  salvarResultados: () => Promise<void>
}

async function registrar(e: EntradaRegistrar): Promise<{ resumo: Resumo; pendentesDeEscrita?: string; semTempo?: boolean }> {
  const { db, destino, modo, dataLista, janelas, resultados } = e
  const { data: tratadasRows } = await db.from('planilha_semanal_publicacoes').select('publicacao_id')
  const tratadas = new Set<string>(((tratadasRows ?? []) as Array<{ publicacao_id: string }>).map(r => r.publicacao_id))
  const plano = planejarRegistros(resultados, janelas, janelas.primeiraRodada, tratadas)

  const avisos: string[] = []
  const previstos: NonNullable<Resumo['previstos']> = []
  const resumo: Resumo = {
    processos: 0, consultasConcluidas: plano.consultasConcluidas, falhasDefinitivas: plano.falhas.length,
    publicacoesNovas: plano.grupos.reduce((n, g) => n + g.publicacoes.length, 0), registrosGerados: 0, registrosPrevistos: 0, alertasGerados: 0, alertasPrevistos: 0,
    jaTratadas: plano.jaTratadas, marcoInicial: plano.marcoInicial.length, destino: destino.nome, janelas, avisos,
  }

  // Histórico da PLANILHA DIÁRIA (informativo): falha aqui não impede o registro.
  let historico = new Map<string, PassagemDiaria[]>()
  let inicioRegistro: string | null = null
  if (plano.grupos.length) {
    try {
      const h = await destino.historico(plano.grupos.map(g => g.cnj), janelas.semanaAnterior)
      historico = h.porCnj; avisos.push(...h.avisos); inicioRegistro = h.inicioRegistro
    } catch (err) { avisos.push(`Histórico da PLANILHA DIÁRIA indisponível: ${erroSeguro(err)}. Os registros dizem "não localizado" sem verificação.`) }
  }
  const existentes = plano.grupos.length || plano.falhas.length ? await destino.existentes() : []
  let erroEscrita: string | undefined

  const upsertTratadas = async (linhas: Array<{ publicacao_id: string; cnj: string; data: string; situacao: 'tratada' | 'marco_inicial'; referencia?: string }>) => {
    if (modo !== 'real' || !linhas.length) return
    const { error } = await db.from('planilha_semanal_publicacoes').upsert(linhas.map(l => ({ ...l, execucao_id: e.execucaoId })), { onConflict: 'publicacao_id' })
    if (error) throw new Error(`Não foi possível gravar as publicações tratadas: ${error.message}`)
  }

  for (const g of plano.grupos) {
    if (Date.now() > e.limiteAte - 15_000) return { resumo, semTempo: true }
    const ids = g.publicacoes.map(p => p.id)
    const jaExiste = existentes.find(x => idsDoMarcador(x.descricao).some(i => ids.includes(i)))
    if (jaExiste) {   // há registro equivalente (ex.: rodada interrompida entre criar e anotar): só anota, não duplica
      await upsertTratadas(g.publicacoes.map(p => ({ publicacao_id: p.id, cnj: g.cnj, data: p.data, situacao: 'tratada' as const, referencia: jaExiste.referencia })))
      resumo.jaTratadas += g.publicacoes.length
      continue
    }
    const dados = { cnj: g.cnj, publicacoes: g.publicacoes, passagens: historico.get(digitosCnj(g.cnj)!) ?? [], semanaAnterior: janelas.semanaAnterior, diasUteisPrazo: e.diasUteis, geradoEm: e.agora, verificacaoCompleta: coberturaCompleta(inicioRegistro, janelas.semanaAnterior), registroDesde: diaDoRegistro(inicioRegistro) }
    const titulo = tituloRegistro(dados), comentario = comentarioRegistro(dados)
    if (modo === 'simulacao') { resumo.registrosPrevistos++; if (previstos.length < 80) previstos.push({ tipo: 'publicacao', cnj: g.cnj, titulo, comentario }); continue }
    try {
      const { referencia } = await destino.criar({ titulo, marcador: marcadorPublicacoes(ids), comentario })
      await upsertTratadas(g.publicacoes.map(p => ({ publicacao_id: p.id, cnj: g.cnj, data: p.data, situacao: 'tratada' as const, referencia })))
      resumo.registrosGerados++
    } catch (err) { erroEscrita = `Falha ao gravar o registro de ${g.cnj}: ${erroSeguro(err)}`; avisos.push(erroEscrita) }
  }

  for (const f of plano.falhas) {
    if (resultados[f.cnj]?.falhaRegistrada) continue
    if (Date.now() > e.limiteAte - 15_000) return { resumo, semTempo: true }
    const marcador = marcadorFalha(digitosCnj(f.cnj)!, dataLista)
    const titulo = tituloFalha(f.cnj, dataLista), comentario = comentarioFalha({ ...f, dataLista, geradoEm: e.agora })
    if (modo === 'simulacao') { resumo.alertasPrevistos++; if (previstos.length < 80) previstos.push({ tipo: 'falha', cnj: f.cnj, titulo, comentario }); continue }
    if (existentes.some(x => x.descricao.includes(marcador))) { resultados[f.cnj].falhaRegistrada = true; continue }
    try {
      await destino.criar({ titulo, marcador, comentario })
      resultados[f.cnj].falhaRegistrada = true; resumo.alertasGerados++
      await e.salvarResultados()
    } catch (err) { erroEscrita = `Falha ao gravar o alerta de ${f.cnj}: ${erroSeguro(err)}`; avisos.push(erroEscrita) }
  }

  if (erroEscrita) return { resumo, pendentesDeEscrita: `${erroEscrita} A rodada não foi concluída; a próxima chamada tenta de novo só o que faltou.` }
  await upsertTratadas(plano.marcoInicial.map(m => ({ publicacao_id: m.publicacao.id, cnj: m.cnj, data: m.publicacao.data, situacao: 'marco_inicial' as const })))
  if (modo === 'simulacao') resumo.previstos = previstos
  return { resumo }
}
