// ─── Calendário forense e contagem de prazo (pré-depuração do Kanban) ───────────
//
// Função pura: sem rede, sem banco. Cálculo SEMPRE sugerido ("conferir"): a rotina nunca
// grava um vencimento como definitivo.
//
// Regras aplicadas:
//   • CPC art. 219: prazo em dias úteis (segunda a sexta, menos feriados).
//   • CPC art. 224 §3º e Lei 11.419/2006 art. 4º §3º: a publicação é o primeiro dia útil
//     depois da disponibilização no Diário; o prazo começa a correr no dia útil seguinte.
//   • CPC art. 220: o prazo fica SUSPENSO de 20/12 a 20/01 (inclusive). Vale também para
//     prazo em dias corridos; a contagem retoma em 21/01.
//
// Dias duvidosos (Segunda, Terça e Quarta de Cinzas do Carnaval, Quarta e Quinta-feira Santa, Corpus Christi, feriados
// municipais de Belo Horizonte, Dia do Advogado, Dia do Servidor): dependem de portaria do
// tribunal de cada ano. Eles NÃO entram como não úteis no vencimento principal (que é então
// o mais cedo, o mais seguro) e geram um segundo vencimento "se suspenderem o expediente".
// Quando os dois diferem, o resultado vem com `conferir: true` e o motivo.
// Base consultada (TJMG, página "Calendário de feriados em 2026 – suspensões de expediente",
// Portaria Conjunta 1.764/2026 e Resolução 458/2004): Carnaval = segunda, terça E Quarta-feira de
// Cinzas (16 a 18/02/2026), Semana Santa = quarta a sexta (1 a 3/04/2026), emenda de Corpus Christi
// em Belo Horizonte (5/06/2026). Regra do tribunal: "prazos que começarem ou vencerem nestes dias
// ficam prorrogados para o primeiro dia útil seguinte". A portaria de 2027 só sai em janeiro de
// 2027 e o TRT-MG (RA 193/2026) tem calendário próprio, ainda não lido: tudo isto vale por analogia
// e por isso continua "conferir".

export type Certeza = 'certo' | 'conferir'
export type DiaNaoUtil = { data: string; nome: string; certeza: Certeza }
export type TipoContagem = 'uteis' | 'corridos'

// ─── Datas (tudo em UTC para não depender do fuso do computador) ─────────────────

const MS_DIA = 86_400_000

function paraDate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d))
}
function paraISO(d: Date): string {
  return d.toISOString().slice(0, 10)
}
function somar(iso: string, dias: number): string {
  return paraISO(new Date(paraDate(iso).getTime() + dias * MS_DIA))
}
function diaSemana(iso: string): number {
  return paraDate(iso).getUTCDay() // 0 = domingo, 6 = sábado
}
function fimDeSemana(iso: string): boolean {
  const d = diaSemana(iso)
  return d === 0 || d === 6
}

/** Recesso forense (CPC art. 220): 20/12 a 20/01, inclusive. */
export function emRecesso(iso: string): boolean {
  const mmdd = iso.slice(5)
  return mmdd >= '12-20' || mmdd <= '01-20'
}

/** Páscoa (calendário gregoriano, algoritmo de Meeus/Jones/Butcher). */
export function pascoa(ano: number): string {
  const a = ano % 19
  const b = Math.floor(ano / 100)
  const c = ano % 100
  const d = Math.floor(b / 4)
  const e = b % 4
  const f = Math.floor((b + 8) / 25)
  const g = Math.floor((b - f + 1) / 3)
  const h = (19 * a + b - d - g + 15) % 30
  const i = Math.floor(c / 4)
  const k = c % 4
  const l = (32 + 2 * e + 2 * i - h - k) % 7
  const m = Math.floor((a + 11 * h + 22 * l) / 451)
  const mes = Math.floor((h + l - 7 * m + 114) / 31)
  const dia = ((h + l - 7 * m + 114) % 31) + 1
  return `${ano}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`
}

/** Dias não úteis do ano (fora fins de semana e o recesso, que são tratados à parte). */
export function diasNaoUteis(ano: number): DiaNaoUtil[] {
  const p = pascoa(ano)
  const lista: DiaNaoUtil[] = [
    // Feriados nacionais fixos e Sexta-feira Santa (Lei 9.093/1995; Lei 14.759/2023 para 20/11)
    { data: `${ano}-01-01`, nome: 'Confraternização Universal', certeza: 'certo' },
    { data: `${ano}-04-21`, nome: 'Tiradentes', certeza: 'certo' },
    { data: `${ano}-05-01`, nome: 'Dia do Trabalho', certeza: 'certo' },
    { data: `${ano}-09-07`, nome: 'Independência', certeza: 'certo' },
    { data: `${ano}-10-12`, nome: 'Nossa Senhora Aparecida', certeza: 'certo' },
    { data: `${ano}-11-02`, nome: 'Finados', certeza: 'certo' },
    { data: `${ano}-11-15`, nome: 'Proclamação da República', certeza: 'certo' },
    { data: `${ano}-12-25`, nome: 'Natal', certeza: 'certo' },
    { data: somar(p, -2), nome: 'Sexta-feira Santa', certeza: 'certo' },
    // Dependem de portaria do tribunal ou de lei municipal: conferir todo ano
    { data: somar(p, -48), nome: 'Segunda-feira de Carnaval', certeza: 'conferir' },
    { data: somar(p, -47), nome: 'Terça-feira de Carnaval', certeza: 'conferir' },
    { data: somar(p, -46), nome: 'Quarta-feira de Cinzas', certeza: 'conferir' },
    { data: somar(p, -4), nome: 'Quarta-feira da Semana Santa', certeza: 'conferir' },
    { data: somar(p, -3), nome: 'Quinta-feira Santa', certeza: 'conferir' },
    { data: somar(p, 60), nome: 'Corpus Christi', certeza: 'conferir' },
    { data: somar(p, 61), nome: 'Sexta-feira após Corpus Christi (emenda; em 2026 o TJMG suspendeu em BH)', certeza: 'conferir' },
    { data: `${ano}-08-11`, nome: 'Dia do Advogado', certeza: 'conferir' },
    { data: `${ano}-08-15`, nome: 'Assunção de Nossa Senhora (feriado de Belo Horizonte)', certeza: 'conferir' },
    { data: `${ano}-10-28`, nome: 'Dia do Servidor Público', certeza: 'conferir' },
    { data: `${ano}-12-08`, nome: 'Nossa Senhora da Conceição (feriado de Belo Horizonte)', certeza: 'conferir' },
  ]
  // Consciência Negra: feriado nacional desde 2024 (Lei 14.759/2023)
  if (ano >= 2024) lista.push({ data: `${ano}-11-20`, nome: 'Dia da Consciência Negra', certeza: 'certo' })
  return lista.sort((x, y) => x.data.localeCompare(y.data))
}

const cache = new Map<number, DiaNaoUtil[]>()
function doAno(ano: number): DiaNaoUtil[] {
  if (!cache.has(ano)) cache.set(ano, diasNaoUteis(ano))
  return cache.get(ano) as DiaNaoUtil[]
}
function acharFeriado(iso: string): DiaNaoUtil | undefined {
  return doAno(Number(iso.slice(0, 4))).find(d => d.data === iso)
}

/** `duvidososContam` = os dias "conferir" são tratados como feriado (true) ou como dia normal (false). */
function naoUtil(iso: string, duvidososSaoFeriado: boolean): boolean {
  if (fimDeSemana(iso)) return true
  const f = acharFeriado(iso)
  if (!f) return false
  return f.certeza === 'certo' || duvidososSaoFeriado
}

function proximoUtil(iso: string, duvidososSaoFeriado: boolean): string {
  let d = somar(iso, 1)
  while (naoUtil(d, duvidososSaoFeriado)) d = somar(d, 1)
  return d
}

// ─── Início do prazo ─────────────────────────────────────────────────────────────

/** A partir da data de disponibilização no Diário: publicação (dia útil seguinte) e início da contagem. */
export function inicioDoPrazo(disponibilizacao: string): { publicacao: string; inicio: string } {
  const publicacao = proximoUtil(disponibilizacao, false)
  const inicio = proximoUtil(publicacao, false)
  return { publicacao, inicio }
}

// ─── Contagem ────────────────────────────────────────────────────────────────────

function contar(inicio: string, dias: number, tipo: TipoContagem, duvidososSaoFeriado: boolean): { vencimento: string; primeiro: string } {
  let atual = inicio
  let contados = 0
  let primeiro = ''
  // Teto de segurança: 3 anos de calendário
  for (let i = 0; i < 1100; i++) {
    const conta = !emRecesso(atual) && (tipo === 'corridos' || !naoUtil(atual, duvidososSaoFeriado))
    if (conta) {
      contados++
      if (!primeiro) primeiro = atual
      if (contados === dias) {
        let fim = atual
        // Vencimento em dia sem expediente prorroga para o primeiro dia útil seguinte
        while (naoUtil(fim, duvidososSaoFeriado) || emRecesso(fim)) fim = somar(fim, 1)
        return { vencimento: fim, primeiro }
      }
    }
    atual = somar(atual, 1)
  }
  throw new Error('Não foi possível calcular o prazo (contagem excedeu o limite).')
}

export type ResultadoPrazo = {
  publicacao: string
  /** Primeiro dia do prazo segundo a regra (pode cair no recesso). */
  inicio: string
  /** Primeiro dia efetivamente contado (depois do recesso, se for o caso). */
  primeiroDiaContado: string
  /** Vencimento principal: dias duvidosos contam como dia normal (a data mais cedo, a mais segura). */
  vencimento: string
  /** Vencimento se os dias duvidosos tiverem o expediente suspenso (igual ao principal quando nada muda). */
  vencimentoSeFacultativosSuspenderem: string
  /** true quando os dois vencimentos diferem: o cálculo depende de portaria do tribunal. */
  conferir: boolean
  motivos: string[]
}

export function calcularPrazoForense(p: { disponibilizacao: string; dias: number; tipo: TipoContagem }): ResultadoPrazo {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(p.disponibilizacao)) throw new Error('Data de disponibilização inválida (use AAAA-MM-DD).')
  if (!Number.isInteger(p.dias) || p.dias < 1) throw new Error('O prazo deve ter ao menos 1 dia.')
  const { publicacao, inicio } = inicioDoPrazo(p.disponibilizacao)
  const principal = contar(inicio, p.dias, p.tipo, false)
  const alternativo = contar(inicio, p.dias, p.tipo, true)
  const conferir = principal.vencimento !== alternativo.vencimento
  const motivos: string[] = []
  if (conferir) {
    const fim = alternativo.vencimento > principal.vencimento ? alternativo.vencimento : principal.vencimento
    for (let d = principal.primeiro; d <= fim; d = somar(d, 1)) {
      const f = acharFeriado(d)
      if (f && f.certeza === 'conferir' && !fimDeSemana(d) && !emRecesso(d)) motivos.push(`${f.nome} (${d.split('-').reverse().join('/')})`)
    }
  }
  return {
    publicacao, inicio, primeiroDiaContado: principal.primeiro,
    vencimento: principal.vencimento, vencimentoSeFacultativosSuspenderem: alternativo.vencimento,
    conferir, motivos,
  }
}
