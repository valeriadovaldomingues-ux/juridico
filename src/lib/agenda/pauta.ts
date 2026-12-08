import { PDFDocument, PDFString, rgb, type PDFFont, type PDFPage, type RGB } from 'pdf-lib'
import { embedCarlito } from '@/lib/pdf/fonte'
import type { SupabaseClient } from '@supabase/supabase-js'
import { wrapText } from '@/lib/documentos-pecas/pdf'
import {
  AUDIENCIA_MODALIDADES, AUDIENCIA_TIPOS, limparNumeroProcesso, responsaveisDaAudiencia, rotuloStatusAudiencia,
} from './audiencia'

// Pauta de audiências por período (substitui o "Relatório de Agendamentos" do EasyJur): só audiências e perícias,
// separadas por dia, cada uma num quadro com processo, órgão, cliente, parte contrária, responsáveis (o 2º é quem
// acompanha), modalidade, link ou endereço e observações. Desenho do modelo montado pela equipe em 08/12/2026.

export interface ItemPauta {
  id: string
  data: string                 // YYYY-MM-DD
  horaInicio: string | null    // HH:MM
  horaFim: string | null
  tipoItem: 'audiencia' | 'pericia'
  tipo: string | null          // Inicial, UNA...
  modalidade: string | null    // Presencial, Virtual, Híbrida
  localOuLink: string | null
  status: 'Aberta' | 'Realizada' | 'Cancelada'
  processo: string | null      // nº CNJ
  comarcaVara: string | null
  cliente: string | null
  parteContraria: string | null
  responsaveis: string[]
  descricao: string | null
  semProcesso: boolean
  tribunal: string | null
  area: string | null          // area_direito do processo
}

type Embutido<T> = T | T[] | null
interface LinhaBanco {
  id: string; tipo: string; status: string; data_inicio: string; hora_inicio: string | null; hora_fim: string | null
  descricao: string | null; responsavel: string | null; process_number: string | null; client_name: string | null
  opposing_party_name: string | null; court: string | null; county: string | null; processo_id: string | null
  audiencia_tipo: string | null; audiencia_modalidade: string | null; audiencia_local: string | null
  cliente: Embutido<{ nome: string | null }>
  processo: Embutido<{
    numero_processo: string | null; vara: string | null; comarca: string | null; tribunal: string | null; parte_contraria: string | null
    area_direito?: string | null
    cliente: Embutido<{ nome: string | null }>
    partes_processo?: Array<{ pessoa_nome: string | null; tipo_parte: string | null }> | null
  }>
}

const um = <T,>(v: Embutido<T>): T | null => (Array.isArray(v) ? v[0] ?? null : v)
const hhmm = (h: string | null) => (h ? h.slice(0, 5) : null)

// Nome em palavras, sem acento, pontuação, "de/da/do/e" nem o tipo societário.
const palavras = (nome: string) => nome.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
  .replace(/\bs[./]a\b\.?/g, ' ').split(/[^a-z0-9]+/).filter(w => w && !/^(de|da|do|das|dos|e|ltda|sa|me|epp|eireli)$/.test(w))

/** O mesmo nome, ainda que um deles esteja abreviado (a partir de duas palavras). */
function mesmoNome(a: string, b: string): boolean {
  const [curto, longo] = [palavras(a), palavras(b)].sort((x, y) => x.length - y.length)
  return curto.length > 0 && (curto.length >= 2 || curto.length === longo.length) && curto.every((w, i) => w === longo[i])
}

/**
 * Parte contrária deduzida das partes do processo, só autor e réu ("terceiro" e "outro" vieram misturados da importação).
 * Se há autor que não é o cliente, o cliente está na defesa; senão, são os réus. Na dúvida, fica em branco.
 */
function dasPartes(partes: Array<{ pessoa_nome: string | null; tipo_parte: string | null }>, clientes: string[]): string | null {
  const ehCliente = (nome: string) => clientes.some(c => mesmoNome(nome, c))
  const validas = partes.flatMap(p => (p.pessoa_nome?.trim() ? [{ nome: p.pessoa_nome.trim(), tipo: p.tipo_parte }] : []))
  const outros = (tipo: string) => [...new Set(validas.filter(p => p.tipo === tipo && !ehCliente(p.nome)).map(p => p.nome))]
  const clienteAutor = validas.some(p => p.tipo === 'autor' && ehCliente(p.nome))
  const autores = clienteAutor ? [] : outros('autor')
  const nomes = autores.length ? autores : outros('reu')
  if (!nomes.length) return null
  return nomes.slice(0, 3).join('; ') + (nomes.length > 3 ? ` e outros ${nomes.length - 3}` : '')
}

/** Monta um item da pauta: dados do processo vinculado e, nas audiências antigas sem vínculo, os que vieram na importação. */
export function montarItemPauta(l: LinhaBanco): ItemPauta {
  const proc = um(l.processo)
  const cliente = um(l.cliente)?.nome ?? um(proc?.cliente ?? null)?.nome ?? l.client_name
  const vara = proc?.vara ?? l.court
  const comarca = proc?.comarca ?? l.county
  return {
    id: l.id,
    data: l.data_inicio,
    horaInicio: hhmm(l.hora_inicio),
    horaFim: hhmm(l.hora_fim),
    tipoItem: l.tipo === 'pericia' ? 'pericia' : 'audiencia',
    tipo: l.audiencia_tipo && l.audiencia_tipo in AUDIENCIA_TIPOS ? AUDIENCIA_TIPOS[l.audiencia_tipo as keyof typeof AUDIENCIA_TIPOS] : null,
    modalidade: l.audiencia_modalidade && l.audiencia_modalidade in AUDIENCIA_MODALIDADES ? AUDIENCIA_MODALIDADES[l.audiencia_modalidade as keyof typeof AUDIENCIA_MODALIDADES] : null,
    localOuLink: l.audiencia_local,
    status: rotuloStatusAudiencia(l.status),
    processo: proc?.numero_processo ?? limparNumeroProcesso(l.process_number),
    comarcaVara: [vara, comarca].filter(Boolean).join(' — ') || null,
    cliente: cliente ?? null,
    parteContraria: l.opposing_party_name?.trim() || proc?.parte_contraria?.trim()
      || dasPartes(proc?.partes_processo ?? [], [um(l.cliente)?.nome, um(proc?.cliente ?? null)?.nome, l.client_name].filter((n): n is string => !!n)),
    responsaveis: responsaveisDaAudiencia(l.responsavel),
    descricao: l.descricao,
    semProcesso: !l.processo_id,
    tribunal: proc?.tribunal ?? null,
    area: proc?.area_direito ?? null,
  }
}

/** Audiências e perícias do período (inclusive canceladas, marcadas como tal), em ordem de data e hora. */
export async function buscarPauta(db: SupabaseClient, de: string, ate: string): Promise<ItemPauta[]> {
  const { data, error } = await db.from('agenda_items')
    .select('id, tipo, status, data_inicio, hora_inicio, hora_fim, descricao, responsavel, process_number, client_name, opposing_party_name, court, county, processo_id, audiencia_tipo, audiencia_modalidade, audiencia_local, cliente:clientes(nome), processo:processos(numero_processo, vara, comarca, tribunal, parte_contraria, area_direito, cliente:clientes(nome), partes_processo(pessoa_nome, tipo_parte))')
    .in('tipo', ['audiencia', 'pericia']).gte('data_inicio', de).lte('data_inicio', ate)
    .order('data_inicio').order('hora_inicio', { nullsFirst: true })
  if (error) throw new Error(error.message)
  return ((data ?? []) as unknown as LinhaBanco[]).map(montarItemPauta)
}

// ── Conteúdo de cada audiência ───────────────────────────────────────────────

const LIMITE_OBSERVACOES = 450
const URL_NO_TEXTO = /https?:\/\/[^\s<>"]+/i
const primeiraUrl = (t: string) => t.match(URL_NO_TEXTO)?.[0].replace(/[.,;:)\]]+$/, '') ?? null

/** CPF e senha escritos na agenda não saem no relatório (ele circula fora do sistema). O link fica inteiro. */
export function semDadoSensivel(texto: string): string {
  return texto
    .replace(/\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/g, '[CPF omitido]')
    .replace(/\bCPF(\s*(?:n[º°o.]*)?\s*[:=]?\s*)\d{11}\b/gi, 'CPF$1[omitido]')
    .replace(/(?<![?&=A-Za-zÀ-ÿ_])(senha(?: de acesso| da (?:reunião|sala|audiência))?|passcode|password)(?:\s*[:=]\s*[^\s,;]+|\s+(?=[^\s,;]*\d)[^\s,;]+)/gi, '$1: [ver no sistema]')
}

const AREAS: Record<string, string> = { civil: 'CÍVEL', trabalhista: 'TRABALHISTA', administrativo: 'ADMINISTRATIVO' }
const area = (a: string | null) => (!a || a === 'outro' ? null : AREAS[a] ?? a.toUpperCase())

const semAcento = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

/** "TRT03 - Tribunal Regional…" → "TRT-3"; depois a vara e, se ela não a disser, a comarca. */
function orgaoDaAudiencia(it: ItemPauta): string {
  const sigla = it.tribunal?.split(' - ')[0].trim().replace(/^TRT-?0?(\d+)$/i, 'TRT-$1') || null
  const [vara, comarca] = (it.comarcaVara ?? '').split(' — ')
  const repetida = comarca && semAcento(vara).includes(semAcento(comarca.split('/')[0]))
  const partes = [vara, repetida ? null : comarca].filter(p => p && !/^TRT\d* - /.test(p) && p !== it.tribunal)
  const jaDita = sigla && vara && semAcento(vara).includes(semAcento(sigla))
  return [jaDita ? null : sigla, ...partes].filter(Boolean).join(' — ') || '—'
}

const PLATAFORMAS: Array<[RegExp, string]> = [[/zoom\.us/i, 'Zoom'], [/teams\.(microsoft|live)\.com/i, 'Microsoft Teams'], [/meet\.google\.com/i, 'Google Meet'], [/webex\.com/i, 'Webex']]

// Marcas que o sistema deixa sobre quem cadastrou: não interessam a quem lê a pauta.
const ANOTACAO_INTERNA = /\[(?:registrad[ao] via|cadastrad[ao] no PEDV)[^\]]*\]/gi

export interface BlocoAudiencia {
  titulo: string
  situacao: string | null
  area: string | null
  pares: Array<[[string, string], [string, string]]>
  responsaveis: string[]
  modalidade: { valor: string; falta: boolean }
  local: { valor: string; url: string | null; falta: boolean }
  observacoes: string | null
}

export function blocoDaAudiencia(it: ItemPauta): BlocoAudiencia {
  const limpa = (it.descricao ?? '').replace(ANOTACAO_INTERNA, '').split('\n').map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n')
  const escrito = it.localOuLink?.trim() || null
  const lugar = escrito ?? primeiraUrl(limpa)
  const plataforma = it.modalidade === 'Virtual' && lugar ? PLATAFORMAS.find(([re]) => re.test(lugar))?.[1] : null
  const soRepete = !!escrito && limpa.includes(escrito) && limpa.length - escrito.length < 15
  const obs = soRepete ? '' : semDadoSensivel(limpa)
  const hora = (h: string) => h.replace(':', 'h')
  const horario = it.horaInicio ? `${hora(it.horaInicio)}${it.horaFim ? ` às ${hora(it.horaFim)}` : ''}` : 'Horário a definir'
  const natureza = it.tipoItem === 'pericia' ? 'Perícia' : it.tipo && it.tipo !== 'Outra' ? it.tipo : 'Audiência'
  return {
    titulo: `${horario} — ${natureza}`,
    situacao: it.status === 'Aberta' ? null : it.status.toUpperCase(),
    area: area(it.area),
    pares: [
      [['Processo', `${it.processo ?? '—'}${it.semProcesso ? ' (SEM PROCESSO VINCULADO NO SISTEMA)' : ''}`], ['Órgão / Vara', orgaoDaAudiencia(it)]],
      [['Cliente', it.cliente ?? '—'], ['Parte contrária', it.parteContraria ?? '—']],
    ],
    responsaveis: it.responsaveis,
    modalidade: it.modalidade
      ? { valor: plataforma ? `${it.modalidade} (${plataforma})` : it.modalidade, falta: false }
      : { valor: 'A DEFINIR', falta: true },
    local: lugar
      ? { valor: semDadoSensivel(lugar), url: primeiraUrl(lugar), falta: false }
      : { valor: it.modalidade === 'Virtual' ? 'Link ainda não disponível' : it.modalidade === 'Presencial' ? 'Endereço não informado' : 'Endereço/link não informado', url: null, falta: true },
    observacoes: !obs ? null : obs.length > LIMITE_OBSERVACOES ? `${obs.slice(0, LIMITE_OBSERVACOES).trimEnd()}… (texto completo no sistema)` : obs,
  }
}

// ── PDF ─────────────────────────────────────────────────────────────────────

const LARGURA = 595.28
const ALTURA = 841.89
const ESQUERDA = 42
const LARGURA_QUADRO = LARGURA - 2 * ESQUERDA
const TOPO = ALTURA - 46
const BASE = 52                       // abaixo disso fica o rodapé

const TAM = 9.5
const TAM_ROTULO = 8.3
const LH = 12.2                       // entrelinha
const FOLGA = 6.4                     // espaço entre campos
const X_VALOR = ESQUERDA + 82
const X_ROTULO_2 = ESQUERDA + 268
const X_VALOR_2 = ESQUERDA + 348
const LARG_1 = X_ROTULO_2 - X_VALOR - 8
const LARG_2 = ESQUERDA + LARGURA_QUADRO - X_VALOR_2 - 7
const LARG_INTEIRA = ESQUERDA + LARGURA_QUADRO - X_VALOR - 7
const ALT_CABECALHO = 20
const ALT_DIA = 30

const TEXTO = rgb(0.08, 0.08, 0.09)
const ROTULO = rgb(0.33, 0.34, 0.36)
const MARINHO = rgb(0.12, 0.165, 0.27)
const COBRE = rgb(0.72, 0.45, 0.2)
const FUNDO = rgb(0.953, 0.957, 0.966)
const BORDA = rgb(0.8, 0.81, 0.83)
const VERMELHO = rgb(0.72, 0.05, 0.18)
const AZUL = rgb(0.05, 0.3, 0.65)
const BRANCO = rgb(1, 1, 1)

/** A fonte padrão do PDF só entende Latin-1 e algumas pontuações; o resto vira espaço em vez de derrubar o arquivo. */
const compativel = (t: string) => t.replace(/[^\x09\x0A\x20-\x7E\xA0-\xFF–—‘’“”•…€™]/g, ' ').replace(/[ \t]+/g, ' ')

/** Como a quebra por palavras, mas parte também o que não cabe numa linha sozinho (links de audiência). */
export function quebrarNaLargura(texto: string, fonte: PDFFont, tam: number, largura: number): string[] {
  return wrapText(texto, fonte, tam, largura).flatMap(linha => {
    const pedacos: string[] = []
    let resto = linha
    while (resto && fonte.widthOfTextAtSize(resto, tam) > largura) {
      let n = resto.length - 1
      while (n > 1 && fonte.widthOfTextAtSize(resto.slice(0, n), tam) > largura) n--
      pedacos.push(resto.slice(0, n))
      resto = resto.slice(n)
    }
    return [...pedacos, resto]
  })
}

const brData = (iso: string) => iso.split('-').reverse().join('/')
const emUtc = (iso: string) => new Date(`${iso}T12:00:00Z`)
const nomeDoDia = (iso: string) =>
  new Intl.DateTimeFormat('pt-BR', { weekday: 'long', timeZone: 'UTC' }).format(emUtc(iso)).replace(/^./, c => c.toUpperCase())

export function periodoPorExtenso(de: string, ate: string): string {
  if (de.slice(0, 7) !== ate.slice(0, 7)) return `Período de ${brData(de)} a ${brData(ate)}`
  const mes = new Intl.DateTimeFormat('pt-BR', { month: 'long', timeZone: 'UTC' }).format(emUtc(de))
  const semana = (emUtc(ate).getTime() - emUtc(de).getTime()) / 86400_000 <= 6
  return `${semana ? 'Semana' : 'Período'} de ${Number(de.slice(8))} a ${Number(ate.slice(8))} de ${mes} de ${de.slice(0, 4)}`
}

interface Trecho { texto: string; negrito?: boolean; cor?: RGB }
interface Coluna { x: number; xValor: number; rotulo: string; linhas: Trecho[][]; url?: string | null }

export async function gerarPautaPdf(itens: ItemPauta[], de: string, ate: string, agora = new Date()): Promise<Uint8Array> {
  const pdf = await PDFDocument.create()
  const { regular: fonte, negrito } = await embedCarlito(pdf)

  let pagina!: PDFPage
  let y = 0                           // topo do próximo elemento

  const novaPagina = () => { pagina = pdf.addPage([LARGURA, ALTURA]); y = TOPO }
  const escrever = (t: string, x: number, base: number, opts: { negrito?: boolean; tam?: number; cor?: RGB } = {}) =>
    pagina.drawText(compativel(t), { x, y: base, size: opts.tam ?? TAM, font: opts.negrito ? negrito : fonte, color: opts.cor ?? TEXTO })
  const larguraDe = (t: string, tam: number, bold = false) => (bold ? negrito : fonte).widthOfTextAtSize(compativel(t), tam)
  function tornarClicavel(x: number, base: number, largura: number, url: string) {
    const anotacao = pdf.context.obj({ Type: 'Annot', Subtype: 'Link', Rect: [x, base - 3, x + largura, base + TAM], Border: [0, 0, 0], A: { Type: 'Action', S: 'URI', URI: PDFString.of(url) } })
    pagina.node.addAnnot(pdf.context.register(anotacao))
  }
  const quebrado = (t: string, largura: number, estilo: Omit<Trecho, 'texto'> = {}): Trecho[][] =>
    quebrarNaLargura(compativel(t), estilo.negrito ? negrito : fonte, TAM, largura).map(texto => [{ ...estilo, texto }])

  /** Os dois nomes na mesma linha quando cabem; o 2º (quem acompanha) em negrito. */
  function linhasDosResponsaveis([primeiro, segundo]: string[]): Trecho[][] {
    if (!primeiro) return [[{ texto: 'A DESIGNAR', negrito: true, cor: VERMELHO }]]
    if (!segundo) return quebrado(primeiro, LARG_INTEIRA, { negrito: true })
    const inicio = `${primeiro} / `
    return larguraDe(inicio, TAM) + larguraDe(segundo, TAM, true) <= LARG_INTEIRA
      ? [[{ texto: inicio }, { texto: segundo, negrito: true }]]
      : [...quebrado(inicio, LARG_INTEIRA), ...quebrado(segundo, LARG_INTEIRA, { negrito: true })]
  }

  function camposDoQuadro(b: BlocoAudiencia): Coluna[][] {
    const inteira = (rotulo: string, linhas: Trecho[][], url?: string | null): Coluna[] => [{ x: ESQUERDA, xValor: X_VALOR, rotulo, linhas, url }]
    return [
      ...b.pares.map(([[r1, v1], [r2, v2]]): Coluna[] => [
        { x: ESQUERDA, xValor: X_VALOR, rotulo: r1, linhas: quebrado(v1, LARG_1) },
        { x: X_ROTULO_2, xValor: X_VALOR_2, rotulo: r2, linhas: quebrado(v2, LARG_2) },
      ]),
      inteira('Responsáveis', linhasDosResponsaveis(b.responsaveis)),
      inteira('Modalidade', quebrado(b.modalidade.valor, LARG_INTEIRA, b.modalidade.falta ? { negrito: true, cor: VERMELHO } : {})),
      inteira('Local / Link', quebrado(b.local.valor, LARG_INTEIRA, { cor: b.local.falta ? VERMELHO : b.local.url ? AZUL : TEXTO }), b.local.url),
      ...(b.observacoes ? [inteira('Observações', quebrado(b.observacoes, LARG_INTEIRA))] : []),
    ]
  }
  const alturaDaFileira = (colunas: Coluna[]) => Math.max(...colunas.map(c => c.linhas.length)) * LH + FOLGA

  novaPagina()
  escrever('PAUTA DE AUDIÊNCIAS', ESQUERDA + 7, y - 14, { negrito: true, tam: 16, cor: MARINHO })
  const quantas = `${itens.length} ${itens.some(i => i.tipoItem === 'pericia') ? 'audiências e perícias' : itens.length === 1 ? 'audiência' : 'audiências'}`
  const geradoEm = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short' }).format(agora)
  escrever(`${periodoPorExtenso(de, ate)} — ${quantas} — gerado em ${geradoEm}`, ESQUERDA + 7, y - 28, { cor: ROTULO })
  y -= 48

  if (itens.length === 0) escrever('Nenhuma audiência ou perícia no período.', ESQUERDA + 7, y - 12)

  let diaAtual = ''
  for (const it of itens) {
    const b = blocoDaAudiencia(it)
    const fileiras = camposDoQuadro(b)
    const altura = ALT_CABECALHO + fileiras.reduce((n, f) => n + alturaDaFileira(f), 0) + 5
    const novoDia = it.data !== diaAtual

    // O quadro fica inteiro numa folha, e o dia nunca fica sozinho no pé da página.
    if (y - altura - (novoDia ? ALT_DIA : 0) < BASE) novaPagina()
    if (novoDia) {
      diaAtual = it.data
      pagina.drawRectangle({ x: ESQUERDA, y: y - 23, width: LARGURA_QUADRO, height: 23, color: MARINHO })
      escrever(`${nomeDoDia(it.data)}, ${brData(it.data)}`, ESQUERDA + 7, y - 15.5, { negrito: true, tam: 11.5, cor: BRANCO })
      y -= ALT_DIA
    }

    pagina.drawRectangle({ x: ESQUERDA, y: y - ALT_CABECALHO, width: LARGURA_QUADRO, height: ALT_CABECALHO, color: FUNDO })
    pagina.drawRectangle({ x: ESQUERDA, y: y - altura, width: LARGURA_QUADRO, height: altura, borderColor: BORDA, borderWidth: 0.7 })
    pagina.drawLine({ start: { x: ESQUERDA, y: y - ALT_CABECALHO }, end: { x: ESQUERDA + LARGURA_QUADRO, y: y - ALT_CABECALHO }, thickness: 0.8, color: COBRE })
    escrever(b.titulo, ESQUERDA + 7, y - 14, { negrito: true, tam: 11, cor: MARINHO })
    if (b.situacao) escrever(b.situacao, ESQUERDA + 7 + larguraDe(b.titulo, 11, true) + 12, y - 14, { negrito: true, cor: VERMELHO })
    if (b.area) escrever(b.area, ESQUERDA + LARGURA_QUADRO - 7 - larguraDe(b.area, TAM_ROTULO, true), y - 13.5, { negrito: true, tam: TAM_ROTULO, cor: COBRE })
    y -= ALT_CABECALHO

    for (const colunas of fileiras) {
      for (const c of colunas) {
        escrever(c.rotulo, c.x + 7, y - 12, { negrito: true, tam: TAM_ROTULO, cor: ROTULO })
        c.linhas.forEach((trechos, i) => {
          const base = y - 12 - i * LH
          let x = c.xValor
          for (const t of trechos) {
            escrever(t.texto, x, base, { negrito: t.negrito, cor: t.cor })
            if (c.url) tornarClicavel(x, base, larguraDe(t.texto, TAM, t.negrito), c.url)
            x += larguraDe(t.texto, TAM, t.negrito)
          }
        })
      }
      y -= alturaDaFileira(colunas)
    }
    y -= 5 + 8
  }

  const [, mesDe, diaDe] = de.split('-')
  const rodape = `Pessoa e do Val Advocacia — Pauta de audiências ${diaDe}/${mesDe} a ${brData(ate)} — fonte: PEDV`
  pdf.getPages().forEach((p, i, todas) => {
    p.drawText(compativel(rodape), { x: ESQUERDA, y: 28, size: 7.5, font: fonte, color: ROTULO })
    const n = `Página ${i + 1} de ${todas.length}`
    p.drawText(n, { x: ESQUERDA + LARGURA_QUADRO - fonte.widthOfTextAtSize(n, 7.5), y: 28, size: 7.5, font: fonte, color: ROTULO })
  })
  return pdf.save()
}
