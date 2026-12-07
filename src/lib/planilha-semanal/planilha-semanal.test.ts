import { describe, expect, it, vi } from 'vitest'
import { calcularJanelas, extrairProcessos, feriadosNacionais, idPublicacao, normalizarPublicacao, prazoEstimado, segundaDaLista, erroSeguro } from './util'
import { planejarRegistros, deveInterromper } from './planejar'
import { consultarProcesso } from './djen'
import { coberturaCompleta, diasNaDiaria, ehColunaDiaria } from './historico'
import { comentarioFalha, comentarioRegistro, idsDoMarcador, marcadorPublicacoes, tituloRegistro } from './cartao'

const CNJ_A = '5001234-56.2026.8.13.0024'
const CNJ_B = '0012345-67.2025.5.03.0001'
const pub = (id: string, data: string) => ({ id, data, tipo: 'Intimação', orgao: '1ª Vara', tribunal: 'TJMG', link: `https://x/${id}` })

describe('extrairProcessos', () => {
  it('pega só CNJ, tira duplicados e ignora protocolos administrativos', () => {
    const t = `${CNJ_A} e de novo ${CNJ_A}<br>${CNJ_B}\nProtocolo Receita 10880.123456/2024-11 e PROCON 2024/00123 e CPF 123.456.789-09`
    expect(extrairProcessos(t)).toEqual([CNJ_A, CNJ_B])
  })
  it('aceita ponto no lugar do primeiro hífen e normaliza', () => {
    expect(extrairProcessos('5001234.56.2026.8.13.0024')).toEqual([CNJ_A])
  })
  it('não confunde número maior que contém o padrão', () => {
    expect(extrairProcessos('95001234-56.2026.8.13.00249')).toEqual([])
  })
  it('lê descrição com HTML do Google', () => {
    expect(extrairProcessos(`<p>${CNJ_A}&nbsp;</p><p>${CNJ_B}</p>`)).toEqual([CNJ_A, CNJ_B])
  })
})

describe('datas e janelas', () => {
  it('segundaDaLista devolve a segunda-feira mais recente', () => {
    expect(segundaDaLista('2026-12-07')).toBe('2026-12-07')
    expect(segundaDaLista('2026-12-09')).toBe('2026-12-07')
    expect(segundaDaLista('2026-12-13')).toBe('2026-12-07')
  })
  it('primeira rodada só cria da semana anterior; consulta olha 30 dias', () => {
    const j = calcularJanelas('2026-12-07', '2026-12-07', true, null)
    expect(j.criacao).toEqual({ inicio: '2026-11-30', fim: '2026-12-06' })
    expect(j.consulta).toEqual({ inicio: '2026-11-07', fim: '2026-12-06' })
  })
  it('depois da primeira, a criação respeita o marco de implantação', () => {
    expect(calcularJanelas('2026-12-14', '2026-12-14', false, '2026-11-30').criacao.inicio).toBe('2026-11-30')
    expect(calcularJanelas('2027-02-01', '2027-02-01', false, '2026-11-30').criacao.inicio).toBe('2027-01-02')
  })
  it('se rodar antes da segunda, não consulta o futuro', () => {
    expect(calcularJanelas('2026-12-07', '2026-12-04', true, null).consulta.fim).toBe('2026-12-04')
  })
  it('prazo estimado de 5 dias úteis pula fim de semana e feriado nacional', () => {
    expect(prazoEstimado('2026-12-04')).toBe('2026-12-11')             // sexta → sexta seguinte
    expect(prazoEstimado('2026-12-18')).toBe('2026-12-28')             // pula o Natal (25/12 sexta)
    expect(feriadosNacionais(2026).has('2026-04-03')).toBe(true)       // Sexta-feira Santa
  })
})

describe('publicações do DJEN', () => {
  it('usa o id do DJEN; sem id, um hash estável do conteúdo', () => {
    expect(idPublicacao(CNJ_A, { id: 99 })).toBe('djen:99')
    const a = idPublicacao(CNJ_A, { data_disponibilizacao: '2026-12-01', texto: 'abc' })
    expect(a).toBe(idPublicacao(CNJ_A, { data_disponibilizacao: '2026-12-01', texto: 'abc' }))
    expect(a).not.toBe(idPublicacao(CNJ_A, { data_disponibilizacao: '2026-12-01', texto: 'abd' }))
  })
  it('descarta item sem data e monta o link público', () => {
    expect(normalizarPublicacao(CNJ_A, { id: 1 })).toBeNull()
    const p = normalizarPublicacao(CNJ_A, { id: 1, data_disponibilizacao: '2026-12-01', siglaTribunal: 'TJMG', nomeOrgao: '2ª Vara', tipoComunicacao: 'Intimação', tipoDocumento: 'Despacho' })!
    expect(p.link).toContain('numeroProcesso=50012345620268130024')
    expect(p.tipo).toBe('Intimação — Despacho')
  })
  it('erroSeguro não deixa endereço nem chave vazar', () => {
    expect(erroSeguro(new Error('falhou https://x.com/a?token=abc123 e key=zzz'))).not.toMatch(/x\.com|abc123|zzz/)
  })
})

describe('planejarRegistros', () => {
  const janelas = { criacao: { inicio: '2026-11-30', fim: '2026-12-06' } }
  it('agrupa várias publicações do mesmo processo num único registro', () => {
    const p = planejarRegistros({ [CNJ_A]: { publicacoes: [pub('1', '2026-12-01'), pub('2', '2026-12-03')], erro: null, tentativas: 1 } }, janelas, true, new Set())
    expect(p.grupos).toHaveLength(1)
    expect(p.grupos[0].publicacoes.map(x => x.id)).toEqual(['1', '2'])
  })
  it('primeira rodada: publicação antiga vira marco inicial, não registro', () => {
    const p = planejarRegistros({ [CNJ_A]: { publicacoes: [pub('old', '2026-11-10'), pub('new', '2026-12-02')], erro: null, tentativas: 1 } }, janelas, true, new Set())
    expect(p.marcoInicial.map(m => m.publicacao.id)).toEqual(['old'])
    expect(p.grupos[0].publicacoes.map(x => x.id)).toEqual(['new'])
  })
  it('não repete publicação já tratada, mas aceita publicação nova do mesmo processo', () => {
    const p = planejarRegistros({ [CNJ_A]: { publicacoes: [pub('1', '2026-12-01'), pub('2', '2026-12-04')], erro: null, tentativas: 1 } }, janelas, false, new Set(['1']))
    expect(p.jaTratadas).toBe(1)
    expect(p.grupos[0].publicacoes.map(x => x.id)).toEqual(['2'])
  })
  it('consulta com falha vira falha definitiva, nunca "sem publicação"', () => {
    const p = planejarRegistros({ [CNJ_B]: { publicacoes: [], erro: 'HTTP 500', tentativas: 5 } }, janelas, true, new Set())
    expect(p.falhas).toEqual([{ cnj: CNJ_B, erro: 'HTTP 500', tentativas: 5 }])
    expect(p.consultasConcluidas).toBe(0)
  })
  it('disjuntor só dispara com falhas seguidas', () => {
    expect(deveInterromper(Array(8).fill({ erro: 'x' }))).toBe(true)
    expect(deveInterromper([...Array(7).fill({ erro: 'x' }), { erro: null }])).toBe(false)
    expect(deveInterromper(Array(3).fill({ erro: 'x' }))).toBe(false)
  })
})

describe('consultarProcesso', () => {
  const resp = (status: number, corpo: unknown = {}, headers: Record<string, string> = {}) => new Response(JSON.stringify(corpo), { status, headers })
  const semEspera = async () => {}
  it('filtra pelas datas de novo e tira duplicadas', async () => {
    const fetchFn = vi.fn().mockResolvedValue(resp(200, { status: 'success', items: [
      { id: 1, data_disponibilizacao: '2026-12-01', siglaTribunal: 'TJMG' },
      { id: 1, data_disponibilizacao: '2026-12-01', siglaTribunal: 'TJMG' },
      { id: 2, data_disponibilizacao: '2026-01-01', siglaTribunal: 'TJMG' },
    ] }))
    const r = await consultarProcesso(CNJ_A, '2026-11-30', '2026-12-06', { fetchFn, dormir: semEspera })
    expect(r.erro).toBeNull()
    expect(r.publicacoes.map(p => p.id)).toEqual(['djen:1'])
  })
  it('respeita Retry-After no 429 e se recupera', async () => {
    const dormir = vi.fn().mockResolvedValue(undefined)
    const fetchFn = vi.fn().mockResolvedValueOnce(resp(429, {}, { 'retry-after': '7' })).mockResolvedValueOnce(resp(200, { status: 'success', items: [] }))
    const r = await consultarProcesso(CNJ_A, '2026-11-30', '2026-12-06', { fetchFn, dormir })
    expect(r.erro).toBeNull(); expect(r.tentativas).toBe(2)
    expect(dormir).toHaveBeenCalledWith(7000)
  })
  it('esgota as tentativas e devolve erro (não "vazio")', async () => {
    const fetchFn = vi.fn().mockResolvedValue(resp(500))
    const r = await consultarProcesso(CNJ_A, '2026-11-30', '2026-12-06', { fetchFn, dormir: semEspera, maxTentativas: 3 })
    expect(r.erro).toMatch(/500/); expect(r.tentativas).toBe(3); expect(r.publicacoes).toEqual([])
  })
  it('403 é bloqueio do ambiente: sinaliza e não insiste', async () => {
    const fetchFn = vi.fn().mockResolvedValue(resp(403))
    const r = await consultarProcesso(CNJ_A, '2026-11-30', '2026-12-06', { fetchFn, dormir: semEspera })
    expect(r.bloqueio).toBe(true); expect(fetchFn).toHaveBeenCalledTimes(1)
  })
  it('sem tempo para esperar, marca interrompida (volta à fila)', async () => {
    const fetchFn = vi.fn().mockResolvedValue(resp(429, {}, { 'retry-after': '30' }))
    const r = await consultarProcesso(CNJ_A, '2026-11-30', '2026-12-06', { fetchFn, dormir: semEspera, limiteAte: Date.now() + 1000 })
    expect(r.interrompida).toBe(true)
  })
})

describe('textos dos registros', () => {
  const base = { cnj: CNJ_A, semanaAnterior: { inicio: '2026-11-30', fim: '2026-12-06' }, diasUteisPrazo: 5, geradoEm: new Date('2026-12-07T11:00:00Z'), verificacaoCompleta: true }
  it('título avisa direto no rosto quando já passou pela diária', () => {
    const t = tituloRegistro({ ...base, publicacoes: [pub('1', '2026-12-04')], passagens: [{ dias: ['2026-12-02'], colunaAtual: 'Tuane', referencia: 'cartão X', fonte: 'pedv' }] })
    expect(t).toMatch(/^⚠️ JÁ PASSOU NA DIÁRIA EM 02\/12 \| ATUAL: Tuane \| .* \| PUBLICAÇÃO DJEN 04\/12$/)
  })
  it('título diz quando NÃO localizou na diária', () => {
    const t = tituloRegistro({ ...base, publicacoes: [pub('1', '2026-12-04')], passagens: [] })
    expect(t).toMatch(/^🆕 NÃO LOCALIZADO NA DIÁRIA \(30\/11-06\/12\)/)
  })
  it('comentário traz link, prazo estimado com ressalva e mantém o registro mesmo com passagem pela diária', () => {
    const c = comentarioRegistro({ ...base, publicacoes: [pub('1', '2026-12-04'), pub('2', '2026-12-05')], passagens: [{ dias: ['2026-12-02'], colunaAtual: 'Tuane', referencia: 'cartão X', fonte: 'pedv' }] })
    expect(c).toContain('https://x/1'); expect(c).toContain('11/12/2026'); expect(c).toContain('conferida por uma pessoa')
    expect(c).toContain('Publicação 2'); expect(c).toContain('Mesmo com a passagem anterior')
  })
  it('sem cobertura completa do registro, o título NÃO afirma "não localizado"', () => {
    const t = tituloRegistro({ ...base, verificacaoCompleta: false, publicacoes: [pub('1', '2026-12-04')], passagens: [] })
    expect(t).toMatch(/^❔ SEM CONFIRMAÇÃO NA DIÁRIA/)
    const c = comentarioRegistro({ ...base, verificacaoCompleta: false, registroDesde: '2026-12-04', publicacoes: [pub('1', '2026-12-04')], passagens: [] })
    expect(c).toContain('Não foi possível confirmar'); expect(c).toContain('04/12/2026')
  })
  it('alerta de falha diz que inconclusivo não é ausência', () => {
    expect(comentarioFalha({ cnj: CNJ_A, erro: 'HTTP 500', tentativas: 5, dataLista: '2026-12-07', geradoEm: new Date() })).toContain('Consulta inconclusiva não significa ausência de publicação')
  })
  it('marcador de publicações é lido de volta', () => {
    expect(idsDoMarcador(`texto\n${marcadorPublicacoes(['djen:2', 'djen:1'])}\nfim`)).toEqual(['djen:1', 'djen:2'])
  })
})

describe('histórico da diária', () => {
  const semana = { inicio: '2026-11-30', fim: '2026-12-06' }
  it('reconhece as colunas da diária', () => {
    expect(ehColunaDiaria('PLANILHA DIÁRIA')).toBe(true)
    expect(ehColunaDiaria('Pesquisa automática DJEN (Planilha diária)')).toBe(true)
    expect(ehColunaDiaria('PLANILHA SEMANAL')).toBe(false)
  })
  it('conta os dias entre entrar e sair da diária, recortados na semana', () => {
    const dias = diasNaDiaria([
      { lista_nome: 'PLANILHA DIÁRIA', arquivado: false, em: '2026-11-25T15:00:00Z' },
      { lista_nome: 'Tuane', arquivado: false, em: '2026-12-02T15:00:00Z' },
    ], semana)
    expect(dias).toEqual(['2026-11-30', '2026-12-01', '2026-12-02'])
  })
  it('arquivar tira o cartão da diária; cartão ainda na diária vai até a semana acabar', () => {
    expect(diasNaDiaria([{ lista_nome: 'PLANILHA DIÁRIA', arquivado: false, em: '2026-12-03T15:00:00Z' }, { lista_nome: 'PLANILHA DIÁRIA', arquivado: true, em: '2026-12-04T15:00:00Z' }], semana)).toEqual(['2026-12-03', '2026-12-04'])
    expect(diasNaDiaria([{ lista_nome: 'PLANILHA DIÁRIA', arquivado: false, em: '2026-12-05T15:00:00Z' }], semana, new Date('2026-12-20T12:00:00Z'))).toEqual(['2026-12-05', '2026-12-06'])
  })
  it('fora da diária ou fora da semana não conta', () => {
    expect(diasNaDiaria([{ lista_nome: 'Tuane', arquivado: false, em: '2026-12-01T15:00:00Z' }], semana)).toEqual([])
    expect(diasNaDiaria([{ lista_nome: 'PLANILHA DIÁRIA', arquivado: false, em: '2026-10-01T15:00:00Z' }, { lista_nome: 'Tuane', arquivado: false, em: '2026-10-05T15:00:00Z' }], semana)).toEqual([])
  })
  it('cobertura só é completa se o registro começou antes da semana', () => {
    expect(coberturaCompleta('2026-11-20T12:00:00Z', semana)).toBe(true)
    expect(coberturaCompleta('2026-12-04T12:00:00Z', semana)).toBe(false)
    expect(coberturaCompleta(null, semana)).toBe(false)
  })
})
