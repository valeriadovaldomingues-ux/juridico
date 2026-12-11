import type { Ferramenta } from './ferramentas'
import { descricaoComMarca } from './marca'
import { entradaDeTempo, formatarTempo, hojeBrasilia, informouTempo, lerTempoDosArgumentos } from './tempo'
import { adicionarRegistro, criarConsultoria, lancarHoras, listarConsultorias, obterConsultoria } from '@/lib/consultorias/servidor'
import { MAX_TEXTO, ROTULO_STATUS, TIPOS_REGISTRO, podeLancarHoras, type StatusConsultoria } from '@/lib/consultorias/tipos'
import type { Quem } from '@/lib/kanban/conversa'

// Consultorias no conector MCP: a mesma área "Consultorias" do PEDV (pedido, e-mails recebidos, respostas e horas).
// Consultoria NÃO é compromisso da Agenda nem processo: as horas são lançadas direto na consultoria e entram no relatório
// do cliente. Toda gravação é em duas etapas (confirmar=true) e leva a marca de que veio pelo Claude.

const UUID = /^[0-9a-f-]{36}$/i
const dataOk = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null)
const texto = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null)
const corta = (v: string | null | undefined, n: number) => (v && v.length > n ? `${v.slice(0, n)}…` : v ?? null)
const semAcento = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()

const STATUS_NA_CRIACAO = ['em_andamento', 'aguardando_cliente', 'concluida'] as const

function previa(resumo: Record<string, unknown>) {
  return {
    confirmacao_necessaria: true,
    resumo,
    instrucao: 'NADA FOI GRAVADO. Mostre este resumo ao usuário e pergunte se pode gravar. Só depois do "sim" chame de novo, com os mesmos argumentos e confirmar=true.',
  }
}
const CONFIRMAR = { type: 'boolean', description: 'false/ausente = só mostra o resumo; true = grava (só depois do "sim" do usuário)' }
const AVISO_DUPLICIDADE = (o: string) => `JÁ EXISTE ${o} parecido (veja possivel_duplicidade). Não grave sem o usuário confirmar que é outro; se confirmar, chame com permitir_duplicado=true.`

const PROPS_TEMPO = {
  minutos: { type: 'number', description: 'OBRIGATÓRIO: tempo gasto (90 = 1h30). Alternativa: horas+minutos, ou inicio+fim (HH:MM)' },
  horas: { type: 'number', description: 'Horas inteiras (use com minutos)' },
  inicio: { type: 'string', description: 'HH:MM (alternativa à duração)' }, fim: { type: 'string', description: 'HH:MM' },
}

function quemE(ctx: Parameters<Ferramenta['executar']>[1], viaClaude = false): Quem {
  return { id: ctx.userId, nome: viaClaude ? `${ctx.nome} (via Claude)` : ctx.nome, role: ctx.role ?? '' }
}

function exigirPapelQueLancaHoras(ctx: Parameters<Ferramenta['executar']>[1]) {
  if (!podeLancarHoras(ctx.role ?? '')) throw new Error('Seu papel não lança horas no escritório, então não cria consultoria nem lança horas por aqui.')
}

const idValido = (v: unknown, rotulo: string) => {
  const id = String(v ?? '').trim()
  if (!UUID.test(id)) throw new Error(`Id de ${rotulo} inválido (use buscar_consultorias).`)
  return id
}

async function acharConsultoria(ctx: Parameters<Ferramenta['executar']>[1], id: string) {
  const { data, error } = await ctx.db.from('consultorias').select('id, titulo, cliente_id, status').eq('id', id).maybeSingle()
  if (error) throw new Error(error.message)
  if (!data) throw new Error('Consultoria não encontrada.')
  return data as { id: string; titulo: string; cliente_id: string | null; status: string }
}

export const CONSULTORIAS_LEITURA: Ferramenta[] = [
  {
    name: 'buscar_consultorias',
    description: 'Procura consultorias da área Consultorias do PEDV (pedido, e-mails, respostas e horas). Filtra por parte do título ou do nome do cliente (`texto`) e/ou por cliente (`cliente_id`, de buscar_clientes). Arquivadas ficam de fora, salvo incluir_arquivadas=true. Devolve até 30, com o id para usar em ver_consultoria, lancar_horas_consultoria e adicionar_registro_consultoria. Use ANTES de criar uma consultoria, para não duplicar.',
    inputSchema: { type: 'object', properties: {
      texto: { type: 'string', description: 'Parte do título ou do nome do cliente (sem diferenciar acentos)' },
      cliente_id: { type: 'string', description: 'Id do cliente (de buscar_clientes)' },
      incluir_arquivadas: { type: 'boolean', description: 'Padrão: false' },
    } },
    async executar(args, ctx) {
      const clienteId = String(args.cliente_id ?? '').trim()
      if (clienteId && !UUID.test(clienteId)) throw new Error('Id de cliente inválido.')
      const busca = semAcento(String(args.texto ?? ''))
      const lista = await listarConsultorias(ctx.db, { incluirArquivadas: args.incluir_arquivadas === true })
      return lista
        .filter(c => !clienteId || c.cliente_id === clienteId)
        .filter(c => !busca || semAcento(`${c.titulo} ${c.cliente_nome ?? ''}`).includes(busca))
        .slice(0, 30)
        .map(c => ({
          id: c.id, titulo: c.titulo, cliente_id: c.cliente_id, cliente: c.cliente_nome, area: c.area, status: ROTULO_STATUS[c.status] ?? c.status,
          data_pedido: c.data_pedido, responsavel: c.responsavel_nome, registros: c.registros, arquivos: c.anexos, minutos: c.minutos, tempo: formatarTempo(c.minutos),
        }))
    },
  },
  {
    name: 'ver_consultoria',
    description: 'Mostra uma consultoria por inteiro: descrição, e-mails recebidos e respostas (registros) e as horas lançadas (sem valores em dinheiro). Use o id de buscar_consultorias.',
    inputSchema: { type: 'object', properties: { id: { type: 'string', description: 'Id da consultoria' } }, required: ['id'] },
    async executar(args, ctx) {
      const id = idValido(args.id, 'consultoria')
      const c = await obterConsultoria(ctx.db, id)
      if (!c) throw new Error('Consultoria não encontrada.')
      return {
        id: c.id, titulo: c.titulo, cliente_id: c.cliente_id, cliente: c.cliente_nome, area: c.area, status: ROTULO_STATUS[c.status] ?? c.status,
        data_pedido: c.data_pedido, responsavel: c.responsavel_nome, descricao: corta(c.descricao, 3000),
        registros: c.registros.map(r => ({ id: r.id, tipo: r.tipo, assunto: r.assunto, data: r.data_ref, autor: r.autor_nome, texto: corta(r.texto, 3000) })),
        arquivos: c.anexos.map(a => ({ nome: a.nome, categoria: a.categoria })),
        horas: c.horas.map(h => ({ id: h.id, data: h.data, minutos: h.minutos, tempo: formatarTempo(h.minutos), descricao: h.descricao, cobravel: h.cobravel, autor: h.autor_nome })),
        total_minutos: c.total_minutos, total_tempo: formatarTempo(c.total_minutos),
      }
    },
  },
]

export const CONSULTORIAS_ESCRITA: Ferramenta[] = [
  {
    name: 'criar_consultoria',
    description: 'Cria uma CONSULTORIA na área Consultorias do PEDV e lança as horas gastas nela, de uma vez. USE ESTA para consultoria (parecer, orientação, análise de contrato ou e-mail, resposta a cliente); NÃO crie consultoria como compromisso da Agenda nem como processo. As horas ficam na própria consultoria e entram no relatório de horas do cliente. O TEMPO GASTO é obrigatório. Guarda também a pergunta do cliente (`pergunta`) e a nossa resposta (`resposta`), se informadas. Antes, confira com buscar_consultorias se já não existe. Duas etapas: sem confirmar=true só mostra o resumo.',
    inputSchema: { type: 'object', properties: {
      titulo: { type: 'string', description: 'Assunto da consultoria (ex.: "Devolução da sala 1402 ao fim da locação")' },
      cliente_id: { type: 'string', description: 'Id do cliente (de buscar_clientes)' },
      area: { type: 'string', description: 'Área, em texto livre (ex.: Trabalhista, Cível, Contratos)' },
      descricao: { type: 'string', description: 'Resumo do que foi pedido e da orientação dada (até 5.000 caracteres)' },
      pergunta: { type: 'string', description: 'Texto da pergunta/e-mail do cliente, como recebido (vira "E-mail recebido")' },
      resposta: { type: 'string', description: 'Nossa resposta, e-mail ou rascunho (vira "Nossa resposta")' },
      status: { type: 'string', enum: [...STATUS_NA_CRIACAO], description: 'Padrão: em_andamento. Use concluida se a resposta já foi dada' },
      data: { type: 'string', description: 'AAAA-MM-DD: dia do pedido e das horas (padrão: hoje)' },
      ...PROPS_TEMPO,
      descricao_horas: { type: 'string', description: 'O que foi feito nas horas (padrão: o título)' },
      cobravel: { type: 'boolean', description: 'Padrão: true' },
      permitir_duplicado: { type: 'boolean', description: 'Só use se o usuário confirmar que é outra consultoria, mesmo havendo uma parecida' },
      confirmar: CONFIRMAR,
    }, required: ['titulo', 'cliente_id'] },
    async executar(args, ctx) {
      exigirPapelQueLancaHoras(ctx)
      const titulo = texto(args.titulo, 160)
      const clienteId = String(args.cliente_id ?? '').trim()
      if (!titulo) throw new Error('Informe o assunto (titulo) da consultoria.')
      if (!UUID.test(clienteId)) throw new Error('Informe o cliente (cliente_id, de buscar_clientes).')
      if (args.data !== undefined && args.data !== '' && !dataOk(args.data)) throw new Error('data inválida: use AAAA-MM-DD.')
      const data = dataOk(args.data) ?? hojeBrasilia()
      const status = args.status === undefined ? 'em_andamento' : STATUS_NA_CRIACAO.find(s => s === args.status)
      if (!status) throw new Error(`status inválido (${STATUS_NA_CRIACAO.join(', ')}).`)
      if (!informouTempo(args)) throw new Error('Informe o tempo gasto na consultoria (minutos, horas+minutos, ou inicio+fim): é obrigatório, para as horas entrarem no relatório do cliente.')
      const tempo = lerTempoDosArgumentos(args, data)
      if (!tempo.ok) throw new Error(tempo.erro)
      const pergunta = texto(args.pergunta, MAX_TEXTO)
      const resposta = texto(args.resposta, MAX_TEXTO)

      const { data: cliente, error: eCli } = await ctx.db.from('clientes').select('id, nome').eq('id', clienteId).maybeSingle()
      if (eCli) throw new Error(eCli.message)
      if (!cliente) throw new Error('Cliente não encontrado.')

      const existentes = (await listarConsultorias(ctx.db, { incluirArquivadas: true }))
        .filter(c => c.cliente_id === clienteId && semAcento(c.titulo) === semAcento(titulo))
        .map(c => ({ id: c.id, titulo: c.titulo, data_pedido: c.data_pedido, status: ROTULO_STATUS[c.status] ?? c.status }))

      const descricao = descricaoComMarca(texto(args.descricao, 4900) ?? '', null, ctx.nome)
      const cobravel = args.cobravel === undefined ? true : Boolean(args.cobravel)
      const resumo: Record<string, unknown> = {
        cliente: cliente.nome, titulo, area: texto(args.area, 60), situacao: ROTULO_STATUS[status as StatusConsultoria], data,
        descricao, tempo: formatarTempo(tempo.tempo.minutos), minutos: tempo.tempo.minutos, cobravel,
        ...(pergunta ? { pergunta: corta(pergunta, 400) } : {}), ...(resposta ? { resposta: corta(resposta, 400) } : {}),
      }
      if (existentes.length) {
        resumo.possivel_duplicidade = existentes
        if (args.permitir_duplicado !== true) return { ...previa(resumo), aviso: AVISO_DUPLICIDADE('uma consultoria') }
      }
      if (args.confirmar !== true) return previa(resumo)

      const quem = quemE(ctx)
      const criada = await criarConsultoria(ctx.db, quem, { titulo, cliente_id: clienteId, area: args.area, descricao, data_pedido: data })
      if (!criada.ok) throw new Error(criada.erro)
      // Consultoria e horas andam juntas: se qualquer etapa falhar, desfaz tudo (nada fica pela metade).
      let etapa = 'a situação'
      try {
        if (status !== 'em_andamento') {
          const { error } = await ctx.db.from('consultorias').update({ status, concluida_em: status === 'concluida' ? new Date().toISOString() : null }).eq('id', criada.id)
          if (error) throw new Error(error.message)
        }
        etapa = 'as horas'
        const horas = await lancarHoras(ctx.db, quem, criada.id, {
          ...entradaDeTempo(args, data), descricao: texto(args.descricao_horas, 300) ?? titulo, cobravel,
        })
        if (!horas.ok) throw new Error(horas.erro)
        const autor = quemE(ctx, true)
        for (const [tipo, assunto, conteudo] of [
          ['email_recebido', 'Pergunta do cliente', pergunta], ['resposta_enviada', 'Nossa resposta', resposta],
        ] as const) {
          if (!conteudo) continue
          etapa = `o texto "${assunto}"`
          const r = await adicionarRegistro(ctx.db, autor, criada.id, { tipo, assunto, texto: conteudo, data_ref: data })
          if (!r.ok) throw new Error(r.erro)
        }
      } catch (e) {
        await ctx.db.from('consultoria_registros').delete().eq('consultoria_id', criada.id)
        await ctx.db.from('agenda_time_entries').delete().eq('consultoria_id', criada.id)
        await ctx.db.from('consultorias').delete().eq('id', criada.id)
        throw new Error(`Não foi possível gravar ${etapa}: ${e instanceof Error ? e.message : String(e)}. Nada foi gravado.`)
      }
      return { gravado: true, id: criada.id, horas_lancadas: true, ...resumo }
    },
  },
  {
    name: 'lancar_horas_consultoria',
    description: 'Lança tempo gasto numa consultoria que JÁ EXISTE (id de buscar_consultorias). As horas ficam na consultoria e entram no relatório do cliente; não cria item na Agenda. Informe o tempo (`minutos`, ou `horas`+`minutos`, ou `inicio`+`fim`). Confere se já existe lançamento parecido no mesmo dia. Duas etapas: sem confirmar=true só mostra o resumo.',
    inputSchema: { type: 'object', properties: {
      consultoria_id: { type: 'string', description: 'Id da consultoria (de buscar_consultorias)' },
      descricao: { type: 'string', description: 'O que foi feito (padrão: o título da consultoria)' },
      observacoes: { type: 'string', description: 'Observações internas (opcional)' },
      data: { type: 'string', description: 'AAAA-MM-DD (padrão: hoje)' },
      ...PROPS_TEMPO,
      cobravel: { type: 'boolean', description: 'Padrão: true' },
      permitir_duplicado: { type: 'boolean', description: 'Só use se o usuário confirmar que é outro lançamento, mesmo havendo um parecido' },
      confirmar: CONFIRMAR,
    }, required: ['consultoria_id'] },
    async executar(args, ctx) {
      const id = idValido(args.consultoria_id, 'consultoria')
      exigirPapelQueLancaHoras(ctx)
      if (args.data !== undefined && args.data !== '' && !dataOk(args.data)) throw new Error('data inválida: use AAAA-MM-DD.')
      const data = dataOk(args.data) ?? hojeBrasilia()
      if (!informouTempo(args)) throw new Error('Informe o tempo gasto (minutos, horas+minutos, ou inicio+fim).')
      const tempo = lerTempoDosArgumentos(args, data)
      if (!tempo.ok) throw new Error(tempo.erro)
      const c = await acharConsultoria(ctx, id)
      if (!c.cliente_id) throw new Error('Esta consultoria está sem cliente. Escolha o cliente na tela antes de lançar horas.')

      const descricao = texto(args.descricao, 300) ?? c.titulo.slice(0, 300)
      const cobravel = args.cobravel === undefined ? true : Boolean(args.cobravel)
      const completa = await obterConsultoria(ctx.db, id)
      const semelhantes = (completa?.horas ?? [])
        .filter(h => h.data === data && (h.minutos === tempo.tempo.minutos || h.descricao.trim().toLowerCase() === descricao.toLowerCase()))
        .map(h => ({ id: h.id, descricao: h.descricao, minutos: h.minutos, autor: h.autor_nome }))
      const resumo: Record<string, unknown> = {
        consultoria: c.titulo, data, descricao, observacoes: texto(args.observacoes, 2000),
        tempo: formatarTempo(tempo.tempo.minutos), minutos: tempo.tempo.minutos, cobravel,
      }
      if (semelhantes.length) {
        resumo.possivel_duplicidade = semelhantes
        if (args.permitir_duplicado !== true) return { ...previa(resumo), aviso: AVISO_DUPLICIDADE('um lançamento') }
      }
      if (args.confirmar !== true) return previa(resumo)

      const r = await lancarHoras(ctx.db, quemE(ctx), id, { ...entradaDeTempo(args, data), descricao, observacoes: args.observacoes, cobravel })
      if (!r.ok) throw new Error(r.erro)
      return { gravado: true, id: r.id, ...resumo }
    },
  },
  {
    name: 'adicionar_registro_consultoria',
    description: 'Guarda um texto numa consultoria que já existe (id de buscar_consultorias): o e-mail/pergunta recebido do cliente (tipo email_recebido), a nossa resposta (resposta_enviada) ou uma anotação (nota). Cole o texto como veio. Não lança horas (para isso, use lancar_horas_consultoria). Duas etapas: sem confirmar=true só mostra o resumo.',
    inputSchema: { type: 'object', properties: {
      consultoria_id: { type: 'string', description: 'Id da consultoria (de buscar_consultorias)' },
      tipo: { type: 'string', enum: [...TIPOS_REGISTRO], description: 'email_recebido, resposta_enviada ou nota' },
      assunto: { type: 'string', description: 'Assunto do e-mail ou título da anotação (opcional)' },
      texto: { type: 'string', description: 'O texto, como veio' },
      data: { type: 'string', description: 'AAAA-MM-DD do e-mail/resposta (padrão: hoje)' },
      confirmar: CONFIRMAR,
    }, required: ['consultoria_id', 'tipo', 'texto'] },
    async executar(args, ctx) {
      const id = idValido(args.consultoria_id, 'consultoria')
      if (!TIPOS_REGISTRO.some(t => t === args.tipo)) throw new Error(`tipo inválido (${TIPOS_REGISTRO.join(', ')}).`)
      const conteudo = texto(args.texto, MAX_TEXTO + 1)
      if (!conteudo) throw new Error('Informe o texto a guardar.')
      if (conteudo.length > MAX_TEXTO) throw new Error('Texto longo demais. Anexe como arquivo na tela da consultoria.')
      if (args.data !== undefined && args.data !== '' && !dataOk(args.data)) throw new Error('data inválida: use AAAA-MM-DD.')
      const c = await acharConsultoria(ctx, id)
      const resumo = { consultoria: c.titulo, tipo: args.tipo, assunto: texto(args.assunto, 200), data: dataOk(args.data) ?? hojeBrasilia(), texto: corta(conteudo, 600), tamanho: conteudo.length }
      if (args.confirmar !== true) return previa(resumo)
      const r = await adicionarRegistro(ctx.db, quemE(ctx, true), id, { tipo: args.tipo, assunto: args.assunto, texto: conteudo, data_ref: dataOk(args.data) ?? undefined })
      if (!r.ok) throw new Error(r.erro)
      return { gravado: true, id: r.id, ...resumo }
    },
  },
]
