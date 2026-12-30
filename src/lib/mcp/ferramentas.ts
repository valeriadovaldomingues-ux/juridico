// Ferramentas de LEITURA do conector MCP do PEDV (as de gravação estão em ferramentas-escrita.ts). Rodam com o cliente de serviço, mas apenas consultas e só do que os
// advogados já veem na tela (processos, agenda, prazos, publicações); nada de financeiro, nada de escrita.

type Db = { from: (t: string) => any; rpc: (f: string, a: Record<string, unknown>) => any }  // eslint-disable-line @typescript-eslint/no-explicit-any

export interface ContextoMcp { db: Db; userId: string; nome: string; podeEscrever?: boolean; role?: string }

export interface Ferramenta {
  name: string
  description: string
  inputSchema: { type: 'object'; properties: Record<string, unknown>; required?: string[] }
  executar: (args: Record<string, unknown>, ctx: ContextoMcp) => Promise<unknown>
}

const hoje = () => new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10) // data em Brasília
const soma = (iso: string, dias: number) => new Date(Date.parse(`${iso}T12:00:00Z`) + dias * 86400_000).toISOString().slice(0, 10)
const dataOk = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null)
const inteiro = (v: unknown, padrao: number, min: number, max: number) => {
  const n = Number(v)
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.trunc(n))) : padrao
}
const corta = (v: unknown, n: number) => (typeof v === 'string' && v.length > n ? `${v.slice(0, n)}…` : v)
const um = <T,>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? v[0] ?? null : v ?? null)

import { todasAsLinhas } from '@/lib/supabase/todas-as-linhas'
import { KANBAN_LEITURA } from './ferramentas-kanban'
import { CONSULTORIAS_LEITURA } from './ferramentas-consultorias'

export const FERRAMENTAS: Ferramenta[] = [
  {
    name: 'agenda',
    description: 'Compromissos da agenda (tarefas, prazos, audiências, eventos) em um período. Por padrão só os da própria pessoa, de hoje até 14 dias à frente.',
    inputSchema: { type: 'object', properties: {
      de: { type: 'string', description: 'Data inicial AAAA-MM-DD (padrão: hoje)' },
      ate: { type: 'string', description: 'Data final AAAA-MM-DD (padrão: 14 dias depois)' },
      so_meus: { type: 'boolean', description: 'true (padrão) = só os meus; false = de todos' },
    } },
    async executar(args, ctx) {
      const de = dataOk(args.de) ?? hoje()
      const ate = dataOk(args.ate) ?? soma(de, 14)
      let q = ctx.db.from('agenda_items')
        .select('id, titulo, tipo, status, data_inicio, hora_inicio, prazo_final, responsavel, descricao, audiencia_tipo, audiencia_modalidade, audiencia_local, processo:processos(id, numero_processo, titulo), cliente:clientes(nome)')
        .gte('data_inicio', de).lte('data_inicio', ate).neq('status', 'cancelado')
        .order('data_inicio').order('hora_inicio').limit(100)
      if (args.so_meus !== false) q = q.ilike('responsavel', `%${ctx.nome}%`)
      const { data, error } = await q
      if (error) throw new Error(error.message)
      return (data ?? []).map((i: Record<string, unknown>) => ({
        id: i.id, data: i.data_inicio, hora: i.hora_inicio, tipo: i.tipo, status: i.status, titulo: i.titulo,
        prazo_final: i.prazo_final, responsavel: i.responsavel, descricao: corta(i.descricao, 400),
        processo: um(i.processo as never), cliente: (um(i.cliente as never) as { nome?: string } | null)?.nome ?? null,
      }))
    },
  },
  {
    name: 'prazos',
    description: 'Prazos pendentes dos processos, por data final. Por padrão só os da própria pessoa, dos próximos 30 dias (inclui atrasados).',
    inputSchema: { type: 'object', properties: {
      dias: { type: 'number', description: 'Quantos dias à frente (padrão 30, máx. 180)' },
      so_meus: { type: 'boolean', description: 'true (padrão) = só os meus; false = de todos' },
    } },
    async executar(args, ctx) {
      const ate = soma(hoje(), inteiro(args.dias, 30, 1, 180))
      let q = ctx.db.from('prazos')
        .select('id, titulo, tipo, data_final, prioridade, status, descricao, processo:processos(id, numero_processo, titulo)')
        .eq('status', 'pendente').lte('data_final', ate).order('data_final').limit(100)
      if (args.so_meus !== false) q = q.eq('responsavel_id', ctx.userId)
      const { data, error } = await q
      if (error) throw new Error(error.message)
      return (data ?? []).map((p: Record<string, unknown>) => ({ ...p, descricao: corta(p.descricao, 300), processo: um(p.processo as never) }))
    },
  },
  {
    name: 'buscar_clientes',
    description: 'Busca clientes por nome ou CPF/CNPJ (sem diferenciar acentos). Devolve até 20, com o id para usar em lancar_horas (consultoria sem processo) e horas_lancadas.',
    inputSchema: { type: 'object', properties: { texto: { type: 'string', description: 'Parte do nome ou do CPF/CNPJ' } }, required: ['texto'] },
    async executar(args, ctx) {
      const texto = String(args.texto ?? '').trim().replace(/[%,()]/g, ' ')
      if (texto.length < 2) throw new Error('Informe pelo menos 2 caracteres.')
      const digitos = texto.replace(/\D/g, '')
      const filtro = digitos.length >= 4 ? `nome.ilike.%${texto}%,cpf_cnpj.ilike.%${digitos}%` : `nome.ilike.%${texto}%`
      const { data, error } = await ctx.db.from('clientes').select('id, nome, cpf_cnpj').is('arquivado_em', null).or(filtro).order('nome').limit(20)
      if (error) throw new Error(error.message)
      return data ?? []
    },
  },
  {
    name: 'buscar_processos',
    description: 'Busca processos por número, título, nome do cliente ou da parte (sem diferenciar acentos). Devolve até 20.',
    inputSchema: { type: 'object', properties: { texto: { type: 'string', description: 'O que procurar' } }, required: ['texto'] },
    async executar(args, ctx) {
      const texto = String(args.texto ?? '').trim()
      if (texto.length < 2) throw new Error('Informe pelo menos 2 caracteres.')
      const { data: ids, error: e1 } = await ctx.db.rpc('processos_ids_busca', { q: texto })
      if (e1) throw new Error(e1.message)
      const lista = ((ids ?? []) as unknown[]).map(x => (typeof x === 'string' ? x : (x as { id?: string })?.id)).filter(Boolean).slice(0, 20)
      if (lista.length === 0) return []
      const { data, error } = await ctx.db.from('processos')
        .select('id, numero_processo, titulo, status, area_direito, cliente:clientes!cliente_id(nome)').in('id', lista)
      if (error) throw new Error(error.message)
      return (data ?? []).map((p: Record<string, unknown>) => ({ ...p, cliente: (um(p.cliente as never) as { nome?: string } | null)?.nome ?? null }))
    },
  },
  {
    name: 'ver_processo',
    description: 'Ficha de um processo: dados, cliente, partes, últimos andamentos, prazos pendentes e próximos compromissos. Use o id devolvido por buscar_processos.',
    inputSchema: { type: 'object', properties: { id: { type: 'string', description: 'Id do processo' } }, required: ['id'] },
    async executar(args, ctx) {
      const id = String(args.id ?? '')
      if (!/^[0-9a-f-]{36}$/i.test(id)) throw new Error('Id de processo inválido.')
      const [proc, partes, andamentos, prazos, agenda] = await Promise.all([
        ctx.db.from('processos').select('id, numero_processo, titulo, status, area_direito, fase, tribunal, vara, comarca, classe_processual, assunto, valor_causa, data_distribuicao, observacoes, cliente:clientes!cliente_id(nome), advogado_caso:profiles!advogado_caso_id(nome)').eq('id', id).maybeSingle(),
        ctx.db.from('partes_processo').select('id, pessoa_nome, tipo_parte, documento').eq('processo_id', id).limit(30),
        ctx.db.from('processo_andamentos').select('id, data_andamento, tipo, titulo, descricao, origem').eq('processo_id', id).order('data_andamento', { ascending: false }).limit(15),
        ctx.db.from('prazos').select('titulo, tipo, data_final, prioridade').eq('processo_id', id).eq('status', 'pendente').order('data_final').limit(20),
        ctx.db.from('agenda_items').select('titulo, tipo, data_inicio, hora_inicio, responsavel').eq('processo_id', id).neq('status', 'cancelado').gte('data_inicio', hoje()).order('data_inicio').limit(20),
      ])
      if (proc.error) throw new Error(proc.error.message)
      if (!proc.data) throw new Error('Processo não encontrado.')
      const p = proc.data as Record<string, unknown>
      return {
        processo: { ...p, observacoes: corta(p.observacoes, 800), cliente: (um(p.cliente as never) as { nome?: string } | null)?.nome ?? null, advogado_responsavel: 'Valéria do Val', quem_cuida_do_caso: (um(p.advogado_caso as never) as { nome?: string } | null)?.nome ?? null, advogado_caso: undefined },
        partes: partes.data ?? [],
        ultimos_andamentos: (andamentos.data ?? []).map((a: Record<string, unknown>) => ({ ...a, descricao: corta(a.descricao, 500) })),
        prazos_pendentes: prazos.data ?? [],
        proximos_compromissos: agenda.data ?? [],
      }
    },
  },
  {
    name: 'horas_lancadas',
    description: 'Horas já lançadas na aba Horas, para conferir antes de lançar de novo (evita duplicidade). Filtra por processo, por pessoa e por período. Não mostra valores em dinheiro.',
    inputSchema: { type: 'object', properties: {
      processo_id: { type: 'string', description: 'Id do processo (de buscar_processos)' },
      cliente_id: { type: 'string', description: 'Id do cliente (de buscar_clientes): mostra todas as horas do cliente, com ou sem processo (inclui consultorias) e as dos processos em que ele é só interessado (nesse caso "cliente" é a empresa atendida). Não lance de novo no nome do interessado.' },
      incluir_interessado: { type: 'boolean', description: 'Padrão: true. Use false para ver só as horas em que ele é o cliente.' },
      responsavel: { type: 'string', description: 'Parte do nome de quem lançou/trabalhou' },
      de: { type: 'string', description: 'Data inicial AAAA-MM-DD (padrão: 30 dias atrás)' }, ate: { type: 'string', description: 'Data final AAAA-MM-DD (padrão: hoje)' },
    } },
    async executar(args, ctx) {
      const ate = dataOk(args.ate) ?? hoje()
      const de = dataOk(args.de) ?? soma(ate, -30)
      const colunas = 'id, inicio_em, descricao_atividade, cobravel, usa_duracao_manual, duracao_manual_minutos, duracao_calculada_minutos, processo:processos(id, numero_processo, titulo), cliente:clientes(nome), agenda_item:agenda_items(responsavel), criado_por_profile:profiles!criado_por(nome), consultoria:consultorias(titulo)'
      const processoId = String(args.processo_id ?? '')
      if (processoId && !/^[0-9a-f-]{36}$/i.test(processoId)) throw new Error('Id de processo inválido.')
      const clienteId = String(args.cliente_id ?? '')
      if (clienteId && !/^[0-9a-f-]{36}$/i.test(clienteId)) throw new Error('Id de cliente inválido.')
      // Em blocos até o fim: o total tem de ser o do período inteiro.
      const buscar = (consulta: () => ReturnType<ReturnType<typeof ctx.db.from>['select']>) => todasAsLinhas<Record<string, unknown>>((a, b) => {
        let q = consulta().gte('inicio_em', `${de}T00:00:00-03:00`).lte('inicio_em', `${ate}T23:59:59-03:00`)
        if (processoId) q = q.eq('processo_id', processoId)
        return q.order('inicio_em', { ascending: false }).order('id', { ascending: false }).range(a, b) as never
      })
      const data = await buscar(() => {
        const q = ctx.db.from('agenda_time_entries').select(colunas)
        return clienteId ? q.eq('cliente_id', clienteId) : q
      })
      if (clienteId && args.incluir_interessado !== false) {
        data.push(...await buscar(() => ctx.db.rpc('horas_do_interessado', { p_cliente: clienteId }).select(colunas) as never))
        data.sort((a, b) => String(b.inicio_em).localeCompare(String(a.inicio_em)))
      }
      const nome = String(args.responsavel ?? '').trim().toLowerCase()
      const linhas: { responsavel: string | null; minutos: number; [k: string]: unknown }[] = data.map((e: Record<string, unknown>) => {
        const item = um(e.agenda_item as never) as { responsavel?: string } | null
        // Hora lançada direto na consultoria não tem item da Agenda: o responsável é quem lançou.
        const quemLancou = (um(e.criado_por_profile as never) as { nome?: string } | null)?.nome ?? null
        const proc = um(e.processo as never) as { id?: string; numero_processo?: string; titulo?: string } | null
        const minutos = Number((e.usa_duracao_manual ? e.duracao_manual_minutos : e.duracao_calculada_minutos) ?? 0)
        return {
          id: e.id, data: String(e.inicio_em ?? '').slice(0, 10), responsavel: item?.responsavel ?? quemLancou, descricao: e.descricao_atividade,
          consultoria: (um(e.consultoria as never) as { titulo?: string } | null)?.titulo ?? null,
          minutos, tempo: `${Math.floor(minutos / 60)}h${String(minutos % 60).padStart(2, '0')}`, cobravel: e.cobravel,
          processo_id: proc?.id ?? null, processo: proc ? `${proc.numero_processo ?? ''} ${proc.titulo ?? ''}`.trim() : null,
          cliente: (um(e.cliente as never) as { nome?: string } | null)?.nome ?? null,
        }
      }).filter((l: { responsavel: string | null }) => !nome || String(l.responsavel ?? '').toLowerCase().includes(nome))
      const somaMin = (ls: typeof linhas) => ls.reduce((t, l) => t + l.minutos, 0)
      const texto = (m: number) => `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}`
      const total = somaMin(linhas)
      return { periodo: { de, ate }, total_minutos: total, total: texto(total), total_cobrado: texto(somaMin(linhas.filter(l => l.cobravel))), lancamentos: linhas }
    },
  },
  {
    name: 'publicacoes',
    description: 'Publicações capturadas (DJEN etc.) nos últimos dias, com prazo/audiência detectados e o processo vinculado. Pode filtrar por texto.',
    inputSchema: { type: 'object', properties: {
      dias: { type: 'number', description: 'Últimos quantos dias (padrão 7, máx. 60)' },
      texto: { type: 'string', description: 'Filtrar por número do processo, tribunal ou texto' },
    } },
    async executar(args, ctx) {
      const desde = soma(hoje(), -inteiro(args.dias, 7, 1, 60))
      const { data, error } = await ctx.db.from('publicacoes')
        .select('*, processo:processos(id, numero_processo, titulo)').gte('data_publicacao', desde).order('data_publicacao', { ascending: false }).limit(60)
      if (error) throw new Error(error.message)
      const q = String(args.texto ?? '').trim().toLowerCase()
      return (data ?? [])
        .filter((p: Record<string, unknown>) => !q || [p.numero_processo, p.tribunal, p.titulo, p.resumo].join(' ').toLowerCase().includes(q))
        .slice(0, 30)
        .map((p: Record<string, unknown>) => ({
          id: p.id, data_publicacao: p.data_publicacao, numero_processo: p.numero_processo, tribunal: p.tribunal, tipo: p.tipo_publicacao,
          texto: corta(p.titulo ?? p.resumo, 700), prazo_detectado: p.prazo_detectado, prazo_data: p.prazo_data,
          audiencia_detectada: p.audiencia_detectada, audiencia_data: p.audiencia_data, processo: um(p.processo as never),
        }))
    },
  },
  ...KANBAN_LEITURA,
  ...CONSULTORIAS_LEITURA,
]
