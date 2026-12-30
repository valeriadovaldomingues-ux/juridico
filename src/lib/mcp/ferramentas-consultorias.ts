import type { Ferramenta } from './ferramentas'
import { descricaoComMarca } from './marca'
import { entradaDeTempo, formatarTempo, hojeBrasilia, informouTempo, lerTempoDosArgumentos } from './tempo'
import {
  BUCKET_CONSULTORIAS, adicionarRegistro, confirmarAnexo, criarConsultoria, editarConsultoria, lancarHoras, listarConsultorias, obterConsultoria, solicitarAnexo,
} from '@/lib/consultorias/servidor'
import {
  CATEGORIAS_ANEXO, MAX_BYTES, MAX_TEXTO, ROTULO_STATUS, STATUS_CONSULTORIA, TIPOS_REGISTRO, podeLancarHoras, podeMexerNaHora, type StatusConsultoria,
} from '@/lib/consultorias/tipos'
import { calculateEffectiveMinutes } from '@/lib/agenda-time-entries'
import type { Quem, Storage } from '@/lib/kanban/conversa'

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

      const { data: cliente, error: eCli } = await ctx.db.from('clientes').select('id, nome').eq('id', clienteId).is('arquivado_em', null).maybeSingle()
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
  {
    name: 'atualizar_consultoria',
    description: 'Corrige uma consultoria que já existe (id de buscar_consultorias): título, cliente, área, descrição, situação (em_andamento, aguardando_cliente, concluida ou arquivada), responsável e data do pedido. Informe só o que muda. A `descricao` SUBSTITUI a descrição inteira (para acrescentar e-mail, resposta ou anotação use adicionar_registro_consultoria). Trocar o cliente leva junto as horas da consultoria (não vale se houver hora já faturada). Não apaga nada. Duas etapas: sem confirmar=true só mostra o antes e o depois.',
    inputSchema: { type: 'object', properties: {
      consultoria_id: { type: 'string', description: 'Id da consultoria (de buscar_consultorias)' },
      titulo: { type: 'string', description: 'Novo assunto' },
      cliente_id: { type: 'string', description: 'Novo cliente (de buscar_clientes)' },
      area: { type: 'string', description: 'Nova área, em texto livre (vazio = tira a área)' },
      descricao: { type: 'string', description: 'Nova descrição (substitui a atual; até 5.000 caracteres)' },
      status: { type: 'string', enum: [...STATUS_CONSULTORIA], description: 'Nova situação' },
      responsavel_id: { type: 'string', description: 'Id da pessoa responsável (vazio = sem responsável)' },
      data_pedido: { type: 'string', description: 'AAAA-MM-DD do pedido' },
      confirmar: CONFIRMAR,
    }, required: ['consultoria_id'] },
    async executar(args, ctx) {
      const id = idValido(args.consultoria_id, 'consultoria')
      exigirPapelQueLancaHoras(ctx)
      const { data: atual, error } = await ctx.db.from('consultorias')
        .select('id, titulo, cliente_id, area, descricao, status, responsavel_id, data_pedido').eq('id', id).maybeSingle()
      if (error) throw new Error(error.message)
      if (!atual) throw new Error('Consultoria não encontrada.')

      const campos = ['titulo', 'cliente_id', 'area', 'descricao', 'status', 'responsavel_id', 'data_pedido'] as const
      const pedidos = campos.filter(c => args[c] !== undefined)
      if (pedidos.length === 0) throw new Error('Diga o que mudar: título, cliente, área, descrição, status, responsavel_id ou data_pedido.')
      if (args.status !== undefined && !STATUS_CONSULTORIA.some(s => s === args.status)) throw new Error(`Situação inválida (${STATUS_CONSULTORIA.join(', ')}).`)
      if (args.data_pedido !== undefined && !dataOk(args.data_pedido)) throw new Error('data_pedido inválida: use AAAA-MM-DD.')
      for (const c of ['cliente_id', 'responsavel_id'] as const) {
        const v = String(args[c] ?? '').trim()
        if (args[c] !== undefined && v && !UUID.test(v)) throw new Error(`Id inválido em ${c}.`)
      }

      const novo = (c: (typeof campos)[number]) => {
        const v = args[c]
        if (c === 'status') return ROTULO_STATUS[v as StatusConsultoria]
        return typeof v === 'string' ? v.trim() : v
      }
      const antes = (c: (typeof campos)[number]) => (c === 'status' ? ROTULO_STATUS[atual.status as StatusConsultoria] ?? atual.status : atual[c] ?? null)
      const mudancas: Record<string, { de: unknown; para: unknown }> = {}
      for (const c of pedidos) {
        const de = antes(c), para = novo(c)
        mudancas[c] = { de: typeof de === 'string' ? corta(de, 300) : de, para: typeof para === 'string' ? corta(para, 300) : para || null }
      }
      const resumo: Record<string, unknown> = { consultoria: atual.titulo, mudancas }
      if (args.cliente_id !== undefined && String(args.cliente_id).trim() !== atual.cliente_id) {
        resumo.aviso_horas = 'As horas lançadas nesta consultoria passam para o novo cliente (e entram no relatório dele). Se alguma já foi faturada, a troca é recusada.'
      }
      if (args.confirmar !== true) return previa(resumo)

      const entrada: Record<string, unknown> = {}
      for (const c of pedidos) entrada[c] = typeof args[c] === 'string' && c !== 'descricao' ? String(args[c]).trim() : args[c]
      const r = await editarConsultoria(ctx.db, quemE(ctx), id, entrada)
      if (!r.ok) throw new Error(r.erro)
      return { gravado: true, id, ...resumo }
    },
  },
  {
    name: 'vincular_horas_a_consultoria',
    description: 'Liga a uma consultoria horas que JÁ ESTAVAM lançadas (ex.: no compromisso que a consultoria tinha na Agenda). Use os ids de horas_lancadas (a coluna `id`). A hora continua sendo a mesma: só passa a aparecer também na consultoria, sem duplicar nem mudar o tempo no relatório do cliente. Só aceita hora do MESMO cliente da consultoria, que não esteja faturada nem ligada a outra consultoria; hora de outra pessoa só gerente ou sócio liga. Até 50 por vez. Duas etapas: sem confirmar=true só mostra o resumo.',
    inputSchema: { type: 'object', properties: {
      consultoria_id: { type: 'string', description: 'Id da consultoria (de buscar_consultorias)' },
      hora_ids: { type: 'array', items: { type: 'string' }, description: 'Ids das horas (coluna id de horas_lancadas)' },
      confirmar: CONFIRMAR,
    }, required: ['consultoria_id', 'hora_ids'] },
    async executar(args, ctx) {
      const id = idValido(args.consultoria_id, 'consultoria')
      exigirPapelQueLancaHoras(ctx)
      if (!Array.isArray(args.hora_ids) || args.hora_ids.length === 0) throw new Error('Informe ao menos uma hora (hora_ids, de horas_lancadas).')
      if (args.hora_ids.length > 50) throw new Error('No máximo 50 horas por vez.')
      const horaIds = [...new Set(args.hora_ids.map(h => idValido(h, 'hora')))]
      const c = await acharConsultoria(ctx, id)
      if (!c.cliente_id) throw new Error('Esta consultoria está sem cliente. Escolha o cliente antes de ligar horas.')

      const { data, error } = await ctx.db.from('agenda_time_entries')
        .select('id, consultoria_id, cliente_id, inicio_em, usa_duracao_manual, duracao_manual_minutos, duracao_calculada_minutos, fim_em, descricao_atividade, status_cobranca, criado_por')
        .in('id', horaIds)
      if (error) throw new Error(error.message)
      const achadas = (data ?? []) as Array<Record<string, unknown> & { id: string }>
      const faltam = horaIds.filter(h => !achadas.some(a => a.id === h))
      if (faltam.length) throw new Error(`Hora não encontrada: ${faltam.join(', ')}.`)

      const quem = quemE(ctx)
      for (const h of achadas) {
        const nome = `${String(h.inicio_em).slice(0, 10)} · ${String(h.descricao_atividade ?? '')}`.trim()
        if (h.consultoria_id === id) throw new Error(`A hora "${nome}" já está nesta consultoria.`)
        if (h.consultoria_id) throw new Error(`A hora "${nome}" já está ligada a outra consultoria: não é mexida por aqui.`)
        if (h.cliente_id !== c.cliente_id) throw new Error(`A hora "${nome}" é de outro cliente que não o da consultoria. Corrija o cliente na tela antes de ligar.`)
        if (h.status_cobranca === 'faturado') throw new Error(`A hora "${nome}" já foi faturada: não dá para mexer.`)
        if (!podeMexerNaHora({ autor_id: (h.criado_por as string | null) ?? null }, { id: quem.id, role: quem.role })) {
          throw new Error(`A hora "${nome}" foi lançada por outra pessoa: só quem lançou, o gerente ou um sócio pode ligá-la.`)
        }
      }
      const minutos = (h: Record<string, unknown>) => calculateEffectiveMinutes(h as never) ?? 0
      const total = achadas.reduce((s, h) => s + minutos(h), 0)
      const resumo = {
        consultoria: c.titulo, quantidade: achadas.length, total_minutos: total, total_tempo: formatarTempo(total),
        horas: achadas.map(h => ({ id: h.id, data: String(h.inicio_em).slice(0, 10), descricao: h.descricao_atividade, minutos: minutos(h) })),
      }
      if (args.confirmar !== true) return previa(resumo)

      const { error: eUp } = await ctx.db.from('agenda_time_entries').update({ consultoria_id: id }).in('id', horaIds)
      if (eUp) throw new Error(eUp.message)
      await ctx.db.from('consultorias').update({ atualizado_em: new Date().toISOString() }).eq('id', id)
      return { gravado: true, ...resumo }
    },
  },
  {
    name: 'preparar_anexo_consultoria',
    description: 'Passo 1 de anexar um ARQUIVO (e-mail em .eml/.msg/PDF, resposta, documento) a uma consultoria que já existe. Cria o anexo como pendente e devolve um endereço de envio temporário (`envio`): com acesso a um terminal, rode o `comando_curl` devolvido, que manda o arquivo local direto ao armazenamento do PEDV (o texto do arquivo NÃO passa pela conversa). Depois chame confirmar_anexo_consultoria; só então o anexo aparece. Até 50 MB. Para e-mail em texto, prefira adicionar_registro_consultoria. Duas etapas: sem confirmar=true só mostra o resumo.',
    inputSchema: { type: 'object', properties: {
      consultoria_id: { type: 'string', description: 'Id da consultoria (de buscar_consultorias)' },
      nome: { type: 'string', description: 'Nome do arquivo, com extensão (ex.: "e-mail do cliente.pdf")' },
      tamanho: { type: 'number', description: 'Tamanho do arquivo em bytes' },
      tipo: { type: 'string', description: 'Tipo MIME (ex.: application/pdf). Padrão: application/octet-stream' },
      categoria: { type: 'string', enum: [...CATEGORIAS_ANEXO], description: 'email_recebido, resposta_enviada ou outro (padrão)' },
      confirmar: CONFIRMAR,
    }, required: ['consultoria_id', 'nome', 'tamanho'] },
    async executar(args, ctx) {
      const id = idValido(args.consultoria_id, 'consultoria')
      exigirPapelQueLancaHoras(ctx)
      const nome = texto(args.nome, 255)
      if (!nome) throw new Error('Informe o nome do arquivo.')
      const tamanho = Number(args.tamanho)
      if (!Number.isFinite(tamanho) || tamanho <= 0) throw new Error('Arquivo vazio: informe o tamanho em bytes.')
      if (tamanho > MAX_BYTES) throw new Error('O arquivo passa de 50 MB.')
      const categoria = CATEGORIAS_ANEXO.find(c => c === args.categoria) ?? 'outro'
      const tipo = texto(args.tipo, 150) ?? 'application/octet-stream'
      const c = await acharConsultoria(ctx, id)
      const resumo = { consultoria: c.titulo, arquivo: nome, tamanho_bytes: tamanho, tipo, categoria }
      if (args.confirmar !== true) return previa(resumo)

      const r = await solicitarAnexo(ctx.db, storageDe(ctx), quemE(ctx, true), id, { nome, tamanho, tipo, categoria })
      if (!r.ok) throw new Error(r.erro)
      const base = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? '').replace(/\/$/, '')
      const url = `${base}/storage/v1/object/upload/sign/${BUCKET_CONSULTORIAS}/${r.caminho.split('/').map(encodeURIComponent).join('/')}?token=${encodeURIComponent(r.token)}`
      return {
        gravado: true, anexo_id: r.anexoId, ...resumo, pendente_de_envio: true,
        envio: {
          metodo: 'PUT', url, cabecalhos: { 'Content-Type': tipo },
          comando_curl: `curl -sS -X PUT -H "Content-Type: ${tipo}" --data-binary @"CAMINHO/DO/ARQUIVO" "${url}"`,
        },
        proximo_passo: 'Envie o arquivo para esse endereço (o endereço vale por tempo limitado) e então chame confirmar_anexo_consultoria com consultoria_id e anexo_id. Sem isso o anexo não aparece.',
      }
    },
  },
  {
    name: 'confirmar_anexo_consultoria',
    description: 'Passo 2 de anexar um arquivo: confere que o arquivo chegou ao armazenamento depois de preparar_anexo_consultoria e só então mostra o anexo na consultoria. Só quem preparou o anexo confirma. Se o arquivo não chegou, avisa e dá para enviar de novo e confirmar outra vez.',
    inputSchema: { type: 'object', properties: {
      consultoria_id: { type: 'string', description: 'Id da consultoria' },
      anexo_id: { type: 'string', description: 'anexo_id devolvido por preparar_anexo_consultoria' },
    }, required: ['consultoria_id', 'anexo_id'] },
    async executar(args, ctx) {
      const id = idValido(args.consultoria_id, 'consultoria')
      const anexoId = idValido(args.anexo_id, 'anexo')
      exigirPapelQueLancaHoras(ctx)
      const r = await confirmarAnexo(ctx.db, storageDe(ctx), quemE(ctx, true), id, anexoId)
      if (!r.ok) throw new Error(r.erro)
      return { gravado: true, consultoria_id: id, anexo_id: anexoId, pronto: true }
    },
  },
]

/** O armazenamento das consultorias, pelo mesmo cliente de serviço do conector. */
function storageDe(ctx: Parameters<Ferramenta['executar']>[1]): Storage {
  const db = ctx.db as unknown as { storage?: { from: (b: string) => Storage } }
  if (!db.storage) throw new Error('Armazenamento indisponível neste conector.')
  return db.storage.from(BUCKET_CONSULTORIAS)
}
