// Importação das pessoas exportadas do EasyJur (CSV "pessoas….csv", separador ";").
//
// Regras (pedido da Valéria, 09/12/2026 — "incluir todos esses dados em clientes"):
//  - todas as pessoas entram em `clientes`, mas o `tipo_contato` segue o rótulo do EasyJur:
//    Cliente → cliente; Parte Adversa e Advogado Adverso → parte_contraria; sem rótulo, Juiz, Colaborador,
//    Outros → comercial (ficam fora da lista de clientes e das buscas de cliente; ela promove quem for cliente);
//  - o rótulo original e o lote ficam em `tags`, para filtrar e desfazer;
//  - quem já existe (mesmo documento, ou mesmo nome único) NUNCA é sobrescrito: só se preenche o que estava vazio;
//  - mesmo nome com documento diferente é outra pessoa (homônimo): entra como nova;
//  - nome repetido em mais de um cadastro existente é "ambígua": não mexe e não duplica;
//  - aniversário só vale para cliente (não gerar aviso de aniversário de parte contrária ou juiz);
//  - órgãos do Judiciário (vara, juízo, juizado, unidade jurisdicional, tribunal, comarca, câmara cível, turma recursal, fórum)
//    NÃO são pessoas: ficam fora da importação (pedido da Valéria, 09/12/2026);
//  - classificar é função pura: a rota lê o banco e grava.

import Papa from 'papaparse'

export interface PessoaEasyJur {
  id: string
  /** Número da linha no arquivo (cabeçalho = 1). */
  linha: number
  nome: string; fantasia: string; cpf: string; cnpj: string; rg: string; rgOrgao: string
  cidade: string; bairro: string; cep: string; estado: string; complemento: string; numero: string; endereco: string
  tel1: string; tel2: string; cel1: string; cel2: string; email1: string; email2: string; contato: string
  aniversario: string; observacoes: string; segmento: string; website: string; status: string; vinculada: string
  profissao: string; nacionalidade: string; estadoCivil: string; genero: string; ctps: string; mae: string; pai: string
  tipoPessoa: string; natureza: string; cnae: string
}

export interface ClienteExistente {
  id: string
  nome: string
  cpf_cnpj: string | null
  email: string | null
  telefone: string | null
  celular: string | null
  cep: string | null
  endereco: string | null
  numero: string | null
  complemento: string | null
  bairro: string | null
  cidade: string | null
  uf: string | null
  observacoes: string | null
  nome_fantasia: string | null
  rg: string | null
  nacionalidade: string | null
  estado_civil: string | null
  profissao: string | null
  data_nascimento: string | null
  tags: string[] | null
  tipo_contato?: string | null
}

export type TipoContato = 'cliente' | 'parte_contraria' | 'comercial'

export interface ClienteNovo {
  nome: string
  tipo_pessoa: 'fisica' | 'juridica'
  cpf_cnpj: string | null
  email: string | null
  telefone: string | null
  celular: string | null
  cep: string | null
  endereco: string | null
  numero: string | null
  complemento: string | null
  bairro: string | null
  cidade: string | null
  uf: string | null
  observacoes: string | null
  nome_fantasia: string | null
  rg: string | null
  nacionalidade: string | null
  estado_civil: string | null
  profissao: string | null
  data_nascimento: string | null
  tipo_contato: TipoContato
  ativo: boolean
  tags: string[]
}

export type ClasseImportacaoPessoa = 'novo' | 'completar' | 'ja_completo' | 'ambigua' | 'orgao_judiciario'

export interface ClassificacaoPessoa {
  pessoa: PessoaEasyJur
  classe: ClasseImportacaoPessoa
  detalhe: string
  existenteId: string | null
  /** Só quando `completar`: campos vazios do cadastro que serão preenchidos. */
  patch?: Record<string, unknown>
}

// ── Leitura do CSV ───────────────────────────────────────────────────────────

const COLUNAS: Record<keyof Omit<PessoaEasyJur, 'linha'>, string> = {
  id: 'Id', nome: 'Nome', fantasia: 'Apelido/Nome Fantasia', cpf: 'CPF', cnpj: 'CNPJ', rg: 'RG', rgOrgao: 'RG Orgao',
  cidade: 'Cidade', bairro: 'Bairro', cep: 'CEP', estado: 'Estado', complemento: 'Complemento', numero: 'Numero', endereco: 'Endereco',
  tel1: 'Telefone 1', tel2: 'Telefone 2', cel1: 'Celular 1', cel2: 'Celular 2', email1: 'Email 1', email2: 'Email 2',
  contato: 'Pessoa para Contato', aniversario: 'Aniversario', observacoes: 'Observacoes', segmento: 'Segmento', website: 'Website',
  status: 'Status', vinculada: 'Pessoa Vinculada', profissao: 'Profissao', nacionalidade: 'Nacionalidade', estadoCivil: 'Estado civil',
  genero: 'Genero', ctps: 'CTPS', mae: 'Nome da Mae', pai: 'Nome do Pai', tipoPessoa: 'Tipo Pessoa', natureza: 'Natureza', cnae: 'CNAE',
}

export function lerCsvPessoas(texto: string): PessoaEasyJur[] {
  const resultado = Papa.parse<Record<string, string>>(texto.replace(/^﻿/, ''), { header: true, delimiter: ';', skipEmptyLines: 'greedy' })
  if (!resultado.meta.fields?.includes('Nome')) return []
  const pessoas: PessoaEasyJur[] = []
  resultado.data.forEach((linha, i) => {
    const p: Record<string, unknown> = { linha: i + 2 }
    for (const [campo, coluna] of Object.entries(COLUNAS)) p[campo] = String(linha[coluna] ?? '').trim()
    if ((p.nome as string) === '') return
    pessoas.push(p as unknown as PessoaEasyJur)
  })
  return pessoas
}

// ── Normalização ─────────────────────────────────────────────────────────────

export function normalizarNome(valor: string): string {
  return (valor ?? '')
    .normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/\s+/g, ' ')
    .replace(/[^A-Z0-9 ]/g, '')
    .trim()
}


// ── Órgãos do Judiciário ─────────────────────────────────────────────────────
// Detecção por palavra inteira e, nos termos que também aparecem em sobrenome ou razão social
// (vara, câmara, foro, comarca), só com o contexto que identifica o órgão. Quem tem rótulo "Juiz" mas
// o nome de uma pessoa (juiz de verdade) NÃO é tratado como órgão.
const PADROES_ORGAO: RegExp[] = [
  /^\d*\s*[AO]?\.?\s*VARAS?\b/,
  /\bVARAS? (DO|DA|DE|DOS|DAS|CIVEL|CIVEIS|CRIMINAL|FEDERAL|UNICA|ESPECIAL|EMPRESARIAL|FAMILIA|FAZENDA)\b/,
  /\bJUIZO\b/,
  /\bJUIZADOS? ESPECIAIS?\b/,
  /^JUIZADO\b/,
  /\bUNIDADES? JURISDICIONAIS?\b|\bUNIDADES? JURISDICIONAL\b/,
  /\bTRIBUNAL\b|\bTRIBUNAIS\b/,
  /\bCOMARCA DE\b/,
  /\bCAMARAS? (CIVEL|CIVEIS|CRIMINAL|CRIMINAIS|REUNIDAS|ESPECIAL|DO TRABALHO)\b/,
  /\bTURMAS? RECURSAIS?\b/,
  /^FORUM (DE|DA|DO|LAFAYETE|CIVEL|CRIMINAL|TRABALHISTA|CENTRAL)\b|^FORO (DE|DA|DO|CENTRAL)\b|\bFORO CENTRAL\b/,
  /\bCEJUSC\b/,
]

export function ehOrgaoJudiciario(nome: string): boolean {
  const n = normalizarNomeComEspacos(nome)
  return n !== '' && PADROES_ORGAO.some(p => p.test(n))
}

function normalizarNomeComEspacos(valor: string): string {
  return (valor ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/\s+/g, ' ').trim()
}

const digitos = (v: string | null | undefined) => (v ?? '').replace(/\D/g, '')
const limpar = (v: string | null | undefined, max = 300) => (v ?? '').replace(/\s+/g, ' ').trim().slice(0, max)
const vazio = (v: string | null | undefined) => !v || !v.trim()

export function formatarDocumento(valor: string): string | null {
  const d = digitos(valor)
  if (d.length === 11) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`
  if (d.length === 14) return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`
  return null
}

/** Documento da pessoa (CNPJ tem prioridade) em dígitos, só se tiver 11 ou 14. */
function docDe(p: PessoaEasyJur): string {
  for (const bruto of [p.cnpj, p.cpf]) {
    const d = digitos(bruto)
    if (d.length === 11 || d.length === 14) return d
  }
  return ''
}

function rotulosDe(p: PessoaEasyJur): string[] {
  return p.tipoPessoa.split('|').map(s => s.trim()).filter(Boolean)
}

const slug = (s: string) => s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

export function tipoContatoDe(p: PessoaEasyJur): TipoContato {
  const r = rotulosDe(p).map(x => x.toLowerCase())
  if (r.includes('cliente')) return 'cliente'
  if (r.includes('parte adversa') || r.includes('advogado adverso')) return 'parte_contraria'
  return 'comercial'
}

function dataIso(valor: string): string | null {
  const m = valor.trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/)
  if (!m) return null
  const [dia, mes, ano] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const d = new Date(Date.UTC(ano, mes - 1, dia))
  if (d.getUTCFullYear() !== ano || d.getUTCMonth() !== mes - 1 || d.getUTCDate() !== dia) return null
  return `${m[3]}-${m[2]}-${m[1]}`
}

function dataDoLote(lote: string): string {
  const m = lote.match(/(\d{4})(\d{2})(\d{2})(?:-[0-9a-z]+)?$/)
  return m ? `${m[3]}/${m[2]}/${m[1]}` : ''
}

const tagsDeRotulo = (p: PessoaEasyJur) => {
  const r = rotulosDe(p).map(slug).filter(Boolean)
  return (r.length ? r : ['sem-tipo']).map(x => `easyjur:${x}`)
}

function camposSimples(p: PessoaEasyJur) {
  const emailOk = (v: string) => (v.includes('@') ? v.trim().toLowerCase().slice(0, 200) : null)
  const fixos = [p.tel1, p.tel2].map(x => limpar(x, 40)).filter(Boolean)
  const celulares = [p.cel1, p.cel2].map(x => limpar(x, 40)).filter(Boolean)
  const emails = [p.email1, p.email2].map(emailOk).filter((e): e is string => !!e)
  const uf = /^[A-Za-z]{2}$/.test(p.estado.trim()) ? p.estado.trim().toUpperCase() : null
  const numero = limpar(p.numero, 30)
  const doc = docDe(p)
  const rg = [limpar(p.rg, 40), limpar(p.rgOrgao, 20)].filter(Boolean).join(' ')
  return {
    doc: doc ? formatarDocumento(doc) : null,
    email: emails[0] ?? null,
    telefone: fixos[0] ?? null,
    celular: celulares[0] ?? null,
    cep: limpar(p.cep, 12) || null,
    endereco: limpar(p.endereco, 300) || null,
    numero: numero && numero !== '0' ? numero : null,
    complemento: limpar(p.complemento, 200) || null,
    bairro: limpar(p.bairro, 120) || null,
    cidade: limpar(p.cidade, 120) || null,
    uf,
    nome_fantasia: limpar(p.fantasia, 300) || null,
    rg: rg || null,
    nacionalidade: limpar(p.nacionalidade, 60) || null,
    estado_civil: limpar(p.estadoCivil, 40) || null,
    profissao: limpar(p.profissao, 120) || null,
    nascimento: dataIso(p.aniversario),
    sobraTelefones: [...fixos.slice(1), ...celulares.slice(1)],
    sobraEmails: emails.slice(1),
  }
}

/** Linhas de observação com o que não tem campo próprio (sem o texto original da pessoa). */
function linhasExtras(p: PessoaEasyJur, guardaNascimento: boolean): string[] {
  const c = camposSimples(p)
  const linhas: string[] = []
  const add = (rotulo: string, valor: string) => { if (valor.trim()) linhas.push(`${rotulo}: ${valor.trim()}`) }
  add('Contato', limpar(p.contato, 200))
  add('Outros telefones', c.sobraTelefones.join(', '))
  add('Outro e-mail', c.sobraEmails.join(', '))
  const emailInvalido = [p.email1, p.email2].filter(e => e && !e.includes('@')).join(', ')
  add('E-mail informado no EasyJur', emailInvalido)
  add('Pessoa vinculada', limpar(p.vinculada, 300))
  add('Mãe', limpar(p.mae, 200))
  add('Pai', limpar(p.pai, 200))
  add('CNAE', limpar(p.cnae, 200))
  add('Segmento', limpar(p.segmento, 300).replace(/\|/g, ', '))
  add('Site', limpar(p.website, 200))
  add('CTPS', limpar(p.ctps, 40))
  const bruto = [p.cnpj, p.cpf].find(d => digitos(d) && digitos(d).length !== 11 && digitos(d).length !== 14)
  if (bruto) add('Documento informado no EasyJur (incompleto)', bruto)
  if (!guardaNascimento && p.aniversario.trim()) add('Aniversário (EasyJur)', p.aniversario)
  return linhas
}

// ── Cadastro novo ────────────────────────────────────────────────────────────

export function paraCliente(p: PessoaEasyJur, lote: string): ClienteNovo {
  const c = camposSimples(p)
  const tipoContato = tipoContatoDe(p)
  const doc = docDe(p)
  const juridica = doc.length === 14 || (doc.length === 0 && p.natureza.toLowerCase().startsWith('j'))
  const extras = linhasExtras(p, tipoContato === 'cliente')
  const marca = `[Importado do EasyJur em ${dataDoLote(lote)}${p.id ? `, Id ${p.id}` : ''}]`
  const observacoes = [p.observacoes.trim(), ...extras, marca].filter(Boolean).join('\n')
  return {
    nome: limpar(p.nome, 300),
    tipo_pessoa: juridica ? 'juridica' : 'fisica',
    cpf_cnpj: c.doc,
    email: c.email,
    telefone: c.telefone,
    celular: c.celular,
    cep: c.cep,
    endereco: c.endereco,
    numero: c.numero,
    complemento: c.complemento,
    bairro: c.bairro,
    cidade: c.cidade,
    uf: c.uf,
    observacoes,
    nome_fantasia: c.nome_fantasia,
    rg: c.rg,
    nacionalidade: c.nacionalidade,
    estado_civil: c.estado_civil,
    profissao: c.profissao,
    data_nascimento: tipoContato === 'cliente' ? c.nascimento : null,
    tipo_contato: tipoContato,
    ativo: true,
    tags: [lote, ...tagsDeRotulo(p)],
  }
}

// ── Unificar o próprio arquivo ───────────────────────────────────────────────

const CAMPOS_TEXTO = Object.keys(COLUNAS).filter(k => !['id', 'tipoPessoa'].includes(k)) as Array<keyof PessoaEasyJur>

function mesclar(base: PessoaEasyJur, outra: PessoaEasyJur): PessoaEasyJur {
  const r = { ...base } as Record<string, unknown>
  for (const k of CAMPOS_TEXTO) if (vazio(r[k] as string) && !vazio(outra[k] as string)) r[k] = outra[k]
  const rotulos = [...new Set([...rotulosDe(base), ...rotulosDe(outra)])]
  r.tipoPessoa = rotulos.length ? `|${rotulos.join('|')}` : ''
  return r as unknown as PessoaEasyJur
}

/** Junta repetidos do arquivo: mesmo documento, ou (sem documento) mesmo nome. Documentos diferentes = pessoas diferentes. */
export function unificar(pessoas: PessoaEasyJur[]): { pessoas: PessoaEasyJur[]; repetidos: number } {
  const porChave = new Map<string, PessoaEasyJur>()
  const ordem: string[] = []
  let repetidos = 0
  for (const p of pessoas) {
    const doc = docDe(p)
    const chave = doc ? `d:${doc}` : `n:${normalizarNome(p.nome)}`
    const atual = porChave.get(chave)
    if (atual) { porChave.set(chave, mesclar(atual, p)); repetidos++ } else { porChave.set(chave, p); ordem.push(chave) }
  }
  return { pessoas: ordem.map(k => porChave.get(k)!), repetidos }
}

// ── Classificação contra o banco ─────────────────────────────────────────────

function montarPatch(e: ClienteExistente, p: PessoaEasyJur, lote: string): Record<string, unknown> {
  const c = camposSimples(p)
  const patch: Record<string, unknown> = {}
  const preencher = (coluna: keyof ClienteExistente, valor: string | null) => {
    if (valor && vazio(e[coluna] as string | null)) patch[coluna] = valor
  }
  preencher('cpf_cnpj', c.doc)
  preencher('email', c.email)
  preencher('telefone', c.telefone)
  preencher('celular', c.celular)
  preencher('cep', c.cep)
  preencher('endereco', c.endereco)
  preencher('numero', c.numero)
  preencher('complemento', c.complemento)
  preencher('bairro', c.bairro)
  preencher('cidade', c.cidade)
  preencher('uf', c.uf)
  preencher('nome_fantasia', c.nome_fantasia)
  preencher('rg', c.rg)
  preencher('nacionalidade', c.nacionalidade)
  preencher('estado_civil', c.estado_civil)
  preencher('profissao', c.profissao)
  const existenteEhCliente = (e.tipo_contato ?? 'cliente') === 'cliente'
  if (existenteEhCliente) preencher('data_nascimento', c.nascimento)

  // Observações: só acrescenta o que ainda não está lá (uma vez); o texto dela fica intacto.
  const atuais = e.observacoes ?? ''
  const novas = [p.observacoes.trim(), ...linhasExtras(p, existenteEhCliente && !!c.nascimento && vazio(e.data_nascimento))]
    .filter(l => l && !atuais.includes(l))
  if (novas.length) {
    const marca = `[Completado com dados do EasyJur em ${dataDoLote(lote)}${p.id ? `, Id ${p.id}` : ''}]`
    patch.observacoes = [atuais.trim(), ...novas, marca].filter(Boolean).join('\n')
  }

  if (Object.keys(patch).length === 0) return patch
  const atuaisTags = e.tags ?? []
  const marcaLote = lote.replace(/^importado-/, 'completado-')
  const novasTags = [marcaLote, ...tagsDeRotulo(p)].filter(t => !atuaisTags.includes(t))
  patch.tags = [...atuaisTags, ...novasTags]
  return patch
}

export function classificar(pessoas: PessoaEasyJur[], existentes: ClienteExistente[], lote: string): ClassificacaoPessoa[] {
  const porDoc = new Map<string, ClienteExistente[]>()
  const porNome = new Map<string, ClienteExistente[]>()
  for (const e of existentes) {
    const d = digitos(e.cpf_cnpj)
    if (d.length === 11 || d.length === 14) porDoc.set(d, [...(porDoc.get(d) ?? []), e])
    const n = normalizarNome(e.nome)
    if (n) porNome.set(n, [...(porNome.get(n) ?? []), e])
  }
  const reivindicados = new Set<string>()

  return pessoas.map((pessoa): ClassificacaoPessoa => {
    if (ehOrgaoJudiciario(pessoa.nome)) {
      return { pessoa, classe: 'orgao_judiciario', detalhe: 'Órgão do Judiciário (vara, juízo, tribunal etc.): não é pessoa, fica fora da importação.', existenteId: null }
    }
    const doc = docDe(pessoa)
    let alvo: ClienteExistente | null = null
    let motivo = ''

    const pelaDoc = doc ? porDoc.get(doc) : undefined
    if (pelaDoc?.length) {
      alvo = pelaDoc[0]
      motivo = 'mesmo documento'
    } else {
      const pelosNomes = porNome.get(normalizarNome(pessoa.nome)) ?? []
      if (pelosNomes.length) {
        if (doc) {
          const semDoc = pelosNomes.filter(c => digitos(c.cpf_cnpj) === '')
          if (semDoc.length === 0) return { pessoa, classe: 'novo', detalhe: 'Mesmo nome de outro cadastro, mas documento diferente (homônimo): entra como novo.', existenteId: null }
          if (semDoc.length > 1) return { pessoa, classe: 'ambigua', detalhe: 'Mais de um cadastro com este nome e sem documento: não foi mexido.', existenteId: null }
          alvo = semDoc[0]
        } else if (pelosNomes.length === 1) {
          alvo = pelosNomes[0]
        } else {
          return { pessoa, classe: 'ambigua', detalhe: 'Mais de um cadastro com este nome: não foi mexido.', existenteId: null }
        }
        motivo = 'mesmo nome'
        if (reivindicados.has(alvo.id)) {
          return doc
            ? { pessoa, classe: 'novo', detalhe: 'Outra pessoa do arquivo já completou este cadastro (homônimo): entra como novo.', existenteId: null }
            : { pessoa, classe: 'ambigua', detalhe: 'Outra pessoa do arquivo já completou este cadastro.', existenteId: null }
        }
      }
    }

    if (!alvo) return { pessoa, classe: 'novo', detalhe: 'Não existe no sistema.', existenteId: null }

    reivindicados.add(alvo.id)
    const patch = montarPatch(alvo, pessoa, lote)
    if (Object.keys(patch).length === 0) return { pessoa, classe: 'ja_completo', detalhe: `Já existe (${motivo}) e nada falta.`, existenteId: alvo.id }
    return { pessoa, classe: 'completar', detalhe: `Já existe (${motivo}): preenche só o que estava vazio.`, existenteId: alvo.id, patch }
  })
}
