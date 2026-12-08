import { PDFDocument } from 'pdf-lib'
import { describe, expect, it } from 'vitest'
import { blocoDaAudiencia, gerarPautaPdf, montarItemPauta, periodoPorExtenso, quebrarNaLargura, semDadoSensivel, type ItemPauta } from './pauta'

const base = {
  id: 'a1', tipo: 'audiencia', status: 'pendente', data_inicio: '2026-11-16', hora_inicio: '08:20:00', hora_fim: '09:20:00',
  descricao: 'Audiência virtual', responsavel: 'Valéria / Débora', process_number: null, client_name: null, opposing_party_name: null,
  court: null, county: null, processo_id: 'p1', audiencia_tipo: 'una', audiencia_modalidade: 'virtual', audiencia_local: 'https://zoom.us/x',
  cliente: null,
  processo: { numero_processo: '0011023-60.2026.5.03.0021', vara: '21ª Vara do Trabalho', comarca: 'Belo Horizonte', tribunal: 'TRT03', parte_contraria: 'AMANDA LAKTINI', cliente: { nome: 'SANTA INES CLINICA ODONTOLOGICA LTDA' } },
}

describe('montagem da pauta', () => {
  it('usa os dados do processo vinculado, os dois responsáveis e os campos da audiência', () => {
    expect(montarItemPauta(base)).toMatchObject({
      horaInicio: '08:20', horaFim: '09:20', tipo: 'UNA', modalidade: 'Virtual', localOuLink: 'https://zoom.us/x', status: 'Aberta',
      processo: '0011023-60.2026.5.03.0021', comarcaVara: '21ª Vara do Trabalho — Belo Horizonte',
      cliente: 'SANTA INES CLINICA ODONTOLOGICA LTDA', parteContraria: 'AMANDA LAKTINI', responsaveis: ['Valéria', 'Débora'], semProcesso: false,
    })
  })
  it('nas audiências antigas sem vínculo, usa o que veio na importação e marca "sem processo"', () => {
    const it = montarItemPauta({
      ...base, processo_id: null, processo: null, status: 'cancelado', audiencia_tipo: null, audiencia_modalidade: null, audiencia_local: null,
      process_number: '"1001633-77.2026.5.02.0053"', client_name: 'ECOMED', opposing_party_name: 'Gabriel', court: 'TRT02', county: null,
    })
    expect(it).toMatchObject({ processo: '1001633-77.2026.5.02.0053', cliente: 'ECOMED', parteContraria: 'Gabriel', comarcaVara: 'TRT02', status: 'Cancelada', semProcesso: true, tipo: null })
  })
  it('aceita relacionamentos que chegam como lista', () => {
    const it = montarItemPauta({ ...base, cliente: [{ nome: 'CLIENTE X' }], processo: [base.processo] })
    expect(it.cliente).toBe('CLIENTE X')
    expect(it.processo).toBe('0011023-60.2026.5.03.0021')
  })
})

describe('parte contrária quando o cadastro do processo não a traz', () => {
  const com = (partes: Array<[string, string]>, cliente = 'GO DESIGN REPRESENTAÇÃO COMERCIAL LTDA') => montarItemPauta({
    ...base,
    processo: { ...base.processo, parte_contraria: null, cliente: { nome: cliente }, partes_processo: partes.map(([tipo_parte, pessoa_nome]) => ({ tipo_parte, pessoa_nome })) },
  }).parteContraria

  it('usa o réu cadastrado nas partes', () => {
    expect(com([['reu', 'VALESSA LIDIANE FIGUEIREDO']])).toBe('VALESSA LIDIANE FIGUEIREDO')
  })
  it('quando há autor que não é o cliente, o cliente está na defesa: a parte contrária é o autor, não o corréu', () => {
    expect(com([['autor', 'NANCI ESTRELA'], ['reu', 'CINEX TECNOLOGIA LTDA']])).toBe('NANCI ESTRELA')
  })
  it('quando o cliente é o autor, a parte contrária é o réu', () => {
    expect(com([['autor', 'Go Design Representacao Comercial Ltda.'], ['reu', 'GOL LINHAS AEREAS S.A.']])).toBe('GOL LINHAS AEREAS S.A.')
  })
  it('reconhece o cliente escrito de outro jeito e não o mostra como parte contrária', () => {
    expect(com([['reu', 'ALIANCA TECNOLOGIA LTDA.']], 'ALIANÇA TECNOLOGIA S.A.')).toBeNull()
  })
  it('não aproveita "terceiro" nem "outro", que vieram misturados da importação', () => {
    expect(com([['terceiro', 'sanderson/banco do brasil'], ['outro', 'FULANO']])).toBeNull()
  })
  it('junta os nomes sem repetir e resume quando são muitos', () => {
    expect(com([['reu', 'A LTDA'], ['reu', 'A LTDA'], ['reu', 'B LTDA']])).toBe('A LTDA; B LTDA')
    expect(com([['reu', 'A'], ['reu', 'B'], ['reu', 'C'], ['reu', 'D'], ['reu', 'E']])).toBe('A; B; C e outros 2')
  })
  it('o que foi escrito na própria audiência ou no processo continua valendo', () => {
    const partes_processo = [{ tipo_parte: 'reu', pessoa_nome: 'DAS PARTES' }]
    expect(montarItemPauta({ ...base, processo: { ...base.processo, partes_processo } }).parteContraria).toBe('AMANDA LAKTINI')
    expect(montarItemPauta({ ...base, opposing_party_name: 'DA AUDIÊNCIA', processo: { ...base.processo, partes_processo } }).parteContraria).toBe('DA AUDIÊNCIA')
    expect(montarItemPauta({ ...base, opposing_party_name: '  ', processo: { ...base.processo, parte_contraria: '', partes_processo } }).parteContraria).toBe('DAS PARTES')
  })
})

describe('PDF da pauta', () => {
  const item = (n: number, extra: Partial<ItemPauta> = {}): ItemPauta => ({
    ...montarItemPauta(base), id: `i${n}`, data: n % 2 ? '2026-11-16' : '2026-11-17', ...extra,
  })
  const comeca = (b: Uint8Array) => Buffer.from(b.slice(0, 5)).toString()

  it('gera um PDF válido com audiências e com o período vazio', async () => {
    expect(comeca(await gerarPautaPdf([item(1), item(2)], '2026-11-16', '2026-11-20'))).toBe('%PDF-')
    expect(comeca(await gerarPautaPdf([], '2026-11-16', '2026-11-20'))).toBe('%PDF-')
  })
  it('não quebra com texto fora do alfabeto da fonte (emoji, CJK) nem com descrição enorme', async () => {
    const r = await gerarPautaPdf([item(1, { descricao: `Teste 😀 日本語 ${'palavra '.repeat(400)}`, localOuLink: 'https://exemplo.com/' + 'a'.repeat(300) })], '2026-11-16', '2026-11-20')
    expect(comeca(r)).toBe('%PDF-')
  })
  it('pagina quando há muitas audiências', async () => {
    const itens = Array.from({ length: 40 }, (_, i) => item(i + 1))
    const r = await gerarPautaPdf(itens, '2026-11-16', '2026-11-20')
    expect((await PDFDocument.load(r)).getPageCount()).toBeGreaterThan(2)
  })
})

describe('o que aparece em cada audiência (modelo de Débora, 08/12/2026)', () => {
  type Extra = Partial<Parameters<typeof montarItemPauta>[0]>
  const bloco = (extra: Extra = {}) => blocoDaAudiencia(montarItemPauta({ ...base, ...extra }))
  const comProcesso = (extra: Record<string, unknown>) => bloco({ processo: { ...base.processo, ...extra } })

  it('o título traz horário e tipo, e a área do processo vai ao lado', () => {
    expect(bloco({ hora_fim: null }).titulo).toBe('08h20 — UNA')
    expect(bloco().titulo).toBe('08h20 às 09h20 — UNA')
    expect(bloco({ hora_inicio: null, hora_fim: null, audiencia_tipo: null, tipo: 'pericia' }).titulo).toBe('Horário a definir — Perícia')
    expect(comProcesso({ area_direito: 'civil' }).area).toBe('CÍVEL')
    expect(comProcesso({ area_direito: 'trabalhista' }).area).toBe('TRABALHISTA')
    expect(comProcesso({ area_direito: 'outro' }).area).toBeNull()
  })
  it('traz processo ao lado do órgão e cliente ao lado da parte contrária', () => {
    expect(comProcesso({ tribunal: 'TRT03 - Tribunal Regional do Trabalho da 3ª Região' }).pares).toEqual([
      [['Processo', '0011023-60.2026.5.03.0021'], ['Órgão / Vara', 'TRT-3 — 21ª Vara do Trabalho — Belo Horizonte']],
      [['Cliente', 'SANTA INES CLINICA ODONTOLOGICA LTDA'], ['Parte contrária', 'AMANDA LAKTINI']],
    ])
    expect(comProcesso({ vara: 'Juizado Especial de Contagem', comarca: 'Contagem/MG', tribunal: 'TJMG' }).pares[0][1][1]).toBe('TJMG — Juizado Especial de Contagem')
    expect(comProcesso({ vara: '8º CEJUSC do Procon Goiás', comarca: 'Goiânia/GO', tribunal: 'Procon Goiás' }).pares[0][1][1]).toBe('8º CEJUSC do Procon Goiás — Goiânia/GO')
  })
  it('mantém os dois responsáveis, na ordem (o 2º é quem acompanha)', () => {
    expect(bloco().responsaveis).toEqual(['Valéria', 'Débora'])
    expect(bloco({ responsavel: '' }).responsaveis).toEqual([])
  })
  it('modalidade diz a plataforma do link; sem modalidade, fica A DEFINIR em destaque', () => {
    expect(bloco().modalidade).toEqual({ valor: 'Virtual (Zoom)', falta: false })
    expect(bloco({ audiencia_local: 'https://teams.microsoft.com/meet/1' }).modalidade.valor).toBe('Virtual (Microsoft Teams)')
    expect(bloco({ audiencia_modalidade: null }).modalidade).toEqual({ valor: 'A DEFINIR', falta: true })
  })
  it('link ou endereço que falta é avisado em destaque', () => {
    expect(bloco().local).toEqual({ valor: 'https://zoom.us/x', url: 'https://zoom.us/x', falta: false })
    expect(bloco({ audiencia_local: null }).local).toEqual({ valor: 'Link ainda não disponível', url: null, falta: true })
    expect(bloco({ audiencia_local: null, audiencia_modalidade: 'presencial' }).local.valor).toBe('Endereço não informado')
    expect(bloco({ audiencia_local: null, audiencia_modalidade: null }).local.valor).toBe('Endereço/link não informado')
  })
  it('se o campo do link está vazio, aproveita o link escrito nas observações', () => {
    expect(bloco({ audiencia_local: null, descricao: 'Sala: https://meet.example/abc.' }).local.url).toBe('https://meet.example/abc')
  })
  it('mantém as quebras de linha e não repete observação que é só o link', () => {
    expect(bloco({ descricao: 'Primeira linha\n\n\nSegunda   linha' }).observacoes).toBe('Primeira linha\nSegunda linha')
    expect(bloco({ audiencia_local: 'Sala 1 - https://x.gd/a', descricao: 'Local Sala 1 - https://x.gd/a' }).observacoes).toBeNull()
  })
  it('tira as anotações internas de quem cadastrou', () => {
    expect(bloco({ descricao: 'Levar documentos.\n\n[registrado via Claude por Fulana]\n[cadastrada no PEDV em 13/11/2026 a partir do evento do Google Agenda criado por x@y.com]' }).observacoes).toBe('Levar documentos.')
    expect(bloco({ descricao: '[registrado via Claude por Fulana]' }).observacoes).toBeNull()
  })
  it('só marca a situação quando não está aberta', () => {
    expect(bloco().situacao).toBeNull()
    expect(bloco({ status: 'cancelado' }).situacao).toBe('CANCELADA')
  })
  it('não leva CPF nem senha para o relatório', () => {
    expect(semDadoSensivel('Reclamante CPF 123.456.789-09, CPF: 12345678909')).not.toMatch(/123\.456|12345678909/)
    for (const t of ['Senha: abc123', 'senha de acesso 998877', 'Passcode=XyZ']) expect(semDadoSensivel(t)).toContain('[ver no sistema]')
    expect(semDadoSensivel('ID da reunião: 1794795775Senha: 4321')).toBe('ID da reunião: 1794795775Senha: [ver no sistema]')
    expect(semDadoSensivel('enviar a senha ao cliente')).toBe('enviar a senha ao cliente')
    expect(semDadoSensivel('https://zoom.us/j/1?pwd=abc123')).toBe('https://zoom.us/j/1?pwd=abc123')
    expect(bloco({ descricao: 'Senha: 5544' }).observacoes).not.toContain('5544')
  })
  it('quebra link comprido para caber na folha', async () => {
    const pdf = await PDFDocument.create()
    const fonte = await pdf.embedFont('Helvetica')
    const linhas = quebrarNaLargura(`ver https://exemplo.com/${'a'.repeat(300)} fim`, fonte, 11, 300)
    expect(linhas.length).toBeGreaterThan(2)
    for (const l of linhas) expect(fonte.widthOfTextAtSize(l, 11)).toBeLessThanOrEqual(300)
  })
  it('o link vai clicável no PDF', async () => {
    const pdf = await PDFDocument.load(await gerarPautaPdf([montarItemPauta(base)], '2026-11-16', '2026-11-20'))
    expect(pdf.getPage(0).node.Annots()?.size()).toBeGreaterThan(0)
  })
  it('descreve o período como no modelo', () => {
    expect(periodoPorExtenso('2026-12-14', '2026-12-18')).toBe('Semana de 14 a 18 de dezembro de 2026')
    expect(periodoPorExtenso('2026-12-01', '2026-12-31')).toBe('Período de 1 a 31 de dezembro de 2026')
    expect(periodoPorExtenso('2026-12-28', '2027-01-03')).toBe('Período de 28/12/2026 a 03/01/2027')
  })
})
