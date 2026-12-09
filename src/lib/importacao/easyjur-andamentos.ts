// Importação dos andamentos exportados do EasyJur (CSV "andamentos14424 (N).csv").
//
// Regras (pedido da Valéria, 09/12/2026):
//  - o ID do EasyJur manda: registro com ID já gravado é "já importado";
//  - sem ID, só é duplicada quando processo + data + texto batem; semelhante NÃO é duplicada: vai para revisão;
//  - a normalização do texto serve só para comparar; o que se grava é o texto original, sem tirar nem pôr;
//  - nunca se escolhe um processo quando o número está cadastrado em mais de um;
//  - classificar é função pura (sem banco): a rota de importação lê o banco e grava.

import Papa from 'papaparse'

export interface LinhaEasyJur {
  arquivo: string
  /** Número da linha no arquivo (cabeçalho = 1). */
  linha: number
  id: string
  cliente: string
  processo: string
  responsavel: string
  tipo: string
  status: string
  descricao: string
  /** AAAA-MM-DD ou null quando vazia/inválida (nunca se inventa data). */
  data: string | null
  leitura: string | null
}

export interface ProcessoCadastrado { id: string; numero_processo: string | null }

export interface AndamentoExistente {
  id: string
  processo_id: string
  /** AAAA-MM-DD (dia gravado). */
  data: string
  titulo: string
  descricao: string | null
  easyjur_id: string | null
}

export type ClasseImportacao =
  | 'ja_importado'
  | 'duplicada_confirmada'
  | 'novo'
  | 'novo_sem_texto'
  | 'duvidosa'
  | 'sem_vinculo'
  | 'sem_andamento'

export interface Classificacao {
  linha: LinhaEasyJur
  classe: ClasseImportacao
  detalhe: string
  processoId: string | null
  /** Registro da base com o qual bateu (ou parecido), quando houver. */
  existenteId: string | null
}

// ── Leitura do CSV ───────────────────────────────────────────────────────────

function paraIso(valor: string | undefined): string | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec((valor ?? '').trim())
  if (!m) return null
  const [, dd, mm, aaaa] = m
  const d = new Date(Date.UTC(Number(aaaa), Number(mm) - 1, Number(dd)))
  if (d.getUTCFullYear() !== Number(aaaa) || d.getUTCMonth() !== Number(mm) - 1 || d.getUTCDate() !== Number(dd)) return null
  return `${aaaa}-${mm}-${dd}`
}

/** `texto` já decodificado (o arquivo vem em Windows-1252). Não altera o conteúdo dos campos. */
export function lerCsvEasyJur(texto: string, arquivo: string): LinhaEasyJur[] {
  const { data } = Papa.parse<Record<string, string>>(texto.replace(/^﻿/, ''), {
    delimiter: ';',
    header: true,
    skipEmptyLines: 'greedy',
  })
  return data.map((r, i) => ({
    arquivo,
    linha: i + 2,
    id: (r['ID'] ?? '').trim(),
    cliente: r['Cliente'] ?? '',
    processo: (r['Processo'] ?? '').trim(),
    responsavel: (r['Responsavel'] ?? '').trim(),
    tipo: (r['Tipo Andamento'] ?? '').trim(),
    status: (r['Status Andamento'] ?? '').trim(),
    descricao: r['Descricao'] ?? '',
    data: paraIso(r['Data']),
    leitura: paraIso(r['Leitura']),
  }))
}

// ── Comparação (nunca altera o que é gravado) ────────────────────────────────

// Entidades nomeadas do HTML 4 (as que o EasyJur usa), com o caractere correspondente.
const ENTIDADES: Record<string, string> = {
  AElig: 'Æ', Aacute: 'Á', Acirc: 'Â', Agrave: 'À', Alpha: 'Α', Aring: 'Å', Atilde: 'Ã', Auml: 'Ä', Beta: 'Β', Ccedil: 'Ç', Chi: 'Χ', Dagger: '‡', Delta: 'Δ', ETH: 'Ð', Eacute: 'É', Ecirc: 'Ê', Egrave: 'È', Epsilon: 'Ε', Eta: 'Η', Euml: 'Ë', Gamma: 'Γ', Iacute: 'Í', Icirc: 'Î', Igrave: 'Ì', Iota: 'Ι', Iuml: 'Ï', Kappa: 'Κ', Lambda: 'Λ', Mu: 'Μ', Ntilde: 'Ñ', Nu: 'Ν', OElig: 'Œ', Oacute: 'Ó', Ocirc: 'Ô', Ograve: 'Ò', Omega: 'Ω', Omicron: 'Ο', Oslash: 'Ø', Otilde: 'Õ', Ouml: 'Ö', Phi: 'Φ', Pi: 'Π', Prime: '″', Psi: 'Ψ', Rho: 'Ρ', Scaron: 'Š', Sigma: 'Σ', THORN: 'Þ', Tau: 'Τ', Theta: 'Θ', Uacute: 'Ú', Ucirc: 'Û', Ugrave: 'Ù', Upsilon: 'Υ', Uuml: 'Ü', Xi: 'Ξ', Yacute: 'Ý', Yuml: 'Ÿ', Zeta: 'Ζ', aacute: 'á', acirc: 'â', acute: '´', aelig: 'æ', agrave: 'à', alefsym: 'ℵ', alpha: 'α', amp: '&', and: '∧', ang: '∠', aring: 'å', asymp: '≈', atilde: 'ã', auml: 'ä', bdquo: '„', beta: 'β', brvbar: '¦', bull: '•', cap: '∩', ccedil: 'ç', cedil: '¸', cent: '¢', chi: 'χ', circ: 'ˆ', clubs: '♣', cong: '≅', copy: '©', crarr: '↵', cup: '∪', curren: '¤', dArr: '⇓', dagger: '†', darr: '↓', deg: '°', delta: 'δ', diams: '♦', divide: '÷', eacute: 'é', ecirc: 'ê', egrave: 'è', empty: '∅', emsp: ' ', ensp: ' ', epsilon: 'ε', equiv: '≡', eta: 'η', eth: 'ð', euml: 'ë', euro: '€', exist: '∃', fnof: 'ƒ', forall: '∀', frac12: '½', frac14: '¼', frac34: '¾', frasl: '⁄', gamma: 'γ', ge: '≥', gt: '>', hArr: '⇔', harr: '↔', hearts: '♥', hellip: '…', iacute: 'í', icirc: 'î', iexcl: '¡', igrave: 'ì', image: 'ℑ', infin: '∞', int: '∫', iota: 'ι', iquest: '¿', isin: '∈', iuml: 'ï', kappa: 'κ', lArr: '⇐', lambda: 'λ', lang: '〈', laquo: '«', larr: '←', lceil: '⌈', ldquo: '“', le: '≤', lfloor: '⌊', lowast: '∗', loz: '◊', lrm: '‎', lsaquo: '‹', lsquo: '‘', lt: '<', macr: '¯', mdash: '—', micro: 'µ', middot: '·', minus: '−', mu: 'μ', nabla: '∇', nbsp: ' ', ndash: '–', ne: '≠', ni: '∋', not: '¬', notin: '∉', nsub: '⊄', ntilde: 'ñ', nu: 'ν', oacute: 'ó', ocirc: 'ô', oelig: 'œ', ograve: 'ò', oline: '‾', omega: 'ω', omicron: 'ο', oplus: '⊕', or: '∨', ordf: 'ª', ordm: 'º', oslash: 'ø', otilde: 'õ', otimes: '⊗', ouml: 'ö', para: '¶', part: '∂', permil: '‰', perp: '⊥', phi: 'φ', pi: 'π', piv: 'ϖ', plusmn: '±', pound: '£', prime: '′', prod: '∏', prop: '∝', psi: 'ψ', quot: '"', rArr: '⇒', radic: '√', rang: '〉', raquo: '»', rarr: '→', rceil: '⌉', rdquo: '”', real: 'ℜ', reg: '®', rfloor: '⌋', rho: 'ρ', rlm: '‏', rsaquo: '›', rsquo: '’', sbquo: '‚', scaron: 'š', sdot: '⋅', sect: '§', shy: '­', sigma: 'σ', sigmaf: 'ς', sim: '∼', spades: '♠', sub: '⊂', sube: '⊆', sum: '∑', sup: '⊃', sup1: '¹', sup2: '²', sup3: '³', supe: '⊇', szlig: 'ß', tau: 'τ', there4: '∴', theta: 'θ', thetasym: 'ϑ', thinsp: ' ', thorn: 'þ', tilde: '˜', times: '×', trade: '™', uArr: '⇑', uacute: 'ú', uarr: '↑', ucirc: 'û', ugrave: 'ù', uml: '¨', upsih: 'ϒ', upsilon: 'υ', uuml: 'ü', weierp: '℘', xi: 'ξ', yacute: 'ý', yen: '¥', yuml: 'ÿ', zeta: 'ζ', zwj: '‍', zwnj: '‌',
}
const NOMES_ORDENADOS = Object.keys(ENTIDADES).sort((a, b) => b.length - a.length)

/** Decodifica entidades HTML mesmo sem o ";" final (ex.: "N&AtildeO" → "NÃO"). Só para comparar ou exibir. */
export function decodificarEntidades(texto: string): string {
  return texto
    .replace(/&#(\d+);?/g, (todo, n: string) => {
      const cp = Number(n)
      const valido = Number.isInteger(cp) && cp >= 0 && cp <= 0x10ffff && !(cp >= 0xd800 && cp <= 0xdfff)
      return valido ? String.fromCodePoint(cp) : todo
    })
    .replace(/&([A-Za-z][A-Za-z0-9]*);?/g, (todo, nome: string) => {
      const achado = NOMES_ORDENADOS.find(n => nome.startsWith(n))
      return achado ? ENTIDADES[achado] + nome.slice(achado.length) : todo
    })
}

function limpoParaComparar(texto: string): string {
  return decodificarEntidades(texto ?? '')
    .normalize('NFC')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
    .replace(/^\d{2}\/\d{2}\/\d{4}\s*[-–]\s*/, '')
}

/** Chave só para comparar: minúsculas, sem acentos, sem pontuação e sem espaços. */
export function chaveDeComparacao(texto: string): string {
  return limpoParaComparar(texto)
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]/g, '')
}

function mesmoTextoLiteral(a: string, b: string): boolean {
  return (a ?? '').replace(/\s+/g, ' ').trim() === (b ?? '').replace(/\s+/g, ' ').trim()
}

function bigramas(s: string): Map<string, number> {
  const m = new Map<string, number>()
  for (let i = 0; i < s.length - 1; i++) {
    const g = s.slice(i, i + 2)
    m.set(g, (m.get(g) ?? 0) + 1)
  }
  return m
}

/** 0 a 1. Contém um dentro do outro = 0,97; senão coeficiente de Dice por bigramas. */
export function similaridade(a: string, b: string): number {
  if (!a || !b) return 0
  if (a.includes(b) || b.includes(a)) return 0.97
  const ba = bigramas(a), bb = bigramas(b)
  let comuns = 0
  for (const [g, n] of ba) comuns += Math.min(n, bb.get(g) ?? 0)
  return (2 * comuns) / (Math.max(a.length - 1, 0) + Math.max(b.length - 1, 0) || 1)
}

export const LIMITE_PARECIDO = 0.85

const soDigitos = (s: string | null | undefined) => (s ?? '').replace(/\D/g, '')

// ── Classificação ────────────────────────────────────────────────────────────

export function classificar(linhas: LinhaEasyJur[], processos: ProcessoCadastrado[], existentes: AndamentoExistente[]): Classificacao[] {
  const porNumero = new Map<string, string[]>()
  const porDigitos = new Map<string, string[]>()
  for (const p of processos) {
    const n = (p.numero_processo ?? '').trim()
    if (n) porNumero.set(n, [...(porNumero.get(n) ?? []), p.id])
    const d = soDigitos(p.numero_processo)
    if (d) porDigitos.set(d, [...(porDigitos.get(d) ?? []), p.id])
  }
  const idsGravados = new Map<string, AndamentoExistente>()
  const porProcesso = new Map<string, AndamentoExistente[]>()
  for (const a of existentes) {
    if (a.easyjur_id) idsGravados.set(a.easyjur_id, a)
    porProcesso.set(a.processo_id, [...(porProcesso.get(a.processo_id) ?? []), a])
  }

  const saida: Classificacao[] = linhas.map(l => ({ linha: l, classe: 'novo', detalhe: '', processoId: null, existenteId: null }))
  const emAnalise = new Map<string, number[]>() // processo|data|chave → índices (para contar repetições)
  const usados = new Set<string>() // andamentos da base já emparelhados

  const definir = (i: number, classe: ClasseImportacao, detalhe = '', existenteId: string | null = null) => {
    saida[i].classe = classe
    saida[i].detalhe = detalhe
    saida[i].existenteId = existenteId
  }

  linhas.forEach((l, i) => {
    if (!l.data || (!l.descricao.trim() && !l.tipo.trim())) return definir(i, 'sem_andamento', 'sem data ou sem texto no arquivo')
    const noIdBase = l.id ? idsGravados.get(l.id) : undefined
    if (noIdBase) { saida[i].processoId = noIdBase.processo_id; return definir(i, 'ja_importado', 'ID do EasyJur já gravado', noIdBase.id) }

    const exato = porNumero.get(l.processo.trim())
    const candidatos = exato ?? porDigitos.get(soDigitos(l.processo)) ?? []
    if (candidatos.length === 0) return definir(i, 'sem_vinculo', 'processo não cadastrado')
    if (candidatos.length > 1) return definir(i, 'duvidosa', `número do processo repetido no sistema (${candidatos.length} cadastros)`)
    saida[i].processoId = candidatos[0]

    if (!l.descricao.trim()) {
      const mesmoTipo = (porProcesso.get(candidatos[0]) ?? []).find(a => a.data === l.data && a.titulo === l.tipo)
      return mesmoTipo
        ? definir(i, 'duvidosa', 'sem texto no EasyJur; já há andamento de mesmo tipo e data na base', mesmoTipo.id)
        : definir(i, 'novo_sem_texto', 'só tipo e data')
    }
    const k = `${candidatos[0]}|${l.data}|${chaveDeComparacao(l.descricao)}`
    emAnalise.set(k, [...(emAnalise.get(k) ?? []), i])
  })

  for (const [k, indices] of emAnalise) {
    const [pid, data, chave] = k.split('|')
    const delaMesmaChave = (porProcesso.get(pid) ?? []).filter(a => a.data === data && chaveDeComparacao(a.descricao ?? '') === chave && !a.easyjur_id)
    indices.forEach((i, ordem) => {
      const par = delaMesmaChave[ordem]
      if (par) {
        usados.add(par.id)
        const literal = mesmoTextoLiteral(par.descricao ?? '', saida[i].linha.descricao)
        return definir(i, 'duplicada_confirmada', literal ? 'texto idêntico' : 'idêntico após normalizar (só formatação)', par.id)
      }
      if (delaMesmaChave.length > 0) {
        return definir(i, 'duvidosa', `o EasyJur traz ${indices.length} ocorrências iguais; a base tem ${delaMesmaChave.length}`, delaMesmaChave[0].id)
      }
      // sem igual: procurar parecido na mesma data, ou o mesmo texto em outra data
      const doProcesso = porProcesso.get(pid) ?? []
      let melhor: { a: AndamentoExistente; s: number } | null = null
      for (const a of doProcesso) {
        if (a.data !== data) continue
        const s = similaridade(chave, chaveDeComparacao(a.descricao ?? ''))
        if (!melhor || s > melhor.s) melhor = { a, s }
      }
      if (melhor && melhor.s >= LIMITE_PARECIDO) {
        return definir(i, 'duvidosa', `mesma data e texto parecido (${Math.round(melhor.s * 100)}%)`, melhor.a.id)
      }
      const outraData = doProcesso.find(a => a.data !== data && chaveDeComparacao(a.descricao ?? '') === chave)
      if (outraData) return definir(i, 'duvidosa', `mesmo texto já existe em outra data (${outraData.data})`, outraData.id)
      definir(i, 'novo')
    })
  }
  return saida
}

/** Dia → carimbo gravado no banco (meia-noite UTC, igual à importação de setembro). */
export const dataParaBanco = (dia: string) => `${dia}T00:00:00+00`

/** Os arquivos do EasyJur vêm em Windows-1252; se vier UTF-8 válido, usa UTF-8. */
export function decodificarArquivo(buffer: ArrayBuffer): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer)
  } catch {
    return new TextDecoder('windows-1252').decode(buffer)
  }
}

/** Formato enviado à função do banco para os registros novos. */
export function paraRegistroNovo(c: Classificacao) {
  const l = c.linha
  const status = l.status.trim().toUpperCase()
  return {
    processo_id: c.processoId,
    data: l.data,
    titulo: l.tipo.trim() || 'Andamento (EasyJur)',
    descricao: l.descricao,
    easyjur_id: l.id,
    status_leitura: status === 'LIDO' || status === 'PENDENTE' ? status : '',
    lido_em: l.leitura ?? '',
    responsavel: l.responsavel,
  }
}

/** Formato enviado à função do banco para a fila de revisão. */
export function paraRegistroRevisao(c: Classificacao) {
  return {
    easyjur_id: c.linha.id,
    categoria: c.classe === 'sem_vinculo' ? 'sem_vinculo' : 'duvidosa',
    motivo: c.detalhe,
    numero_processo: c.linha.processo,
    processo_id: c.processoId ?? '',
    andamento_parecido_id: c.existenteId ?? '',
    linha: c.linha,
  }
}
