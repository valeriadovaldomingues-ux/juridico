import { describe, expect, it } from 'vitest'
import {
  chaveDeComparacao,
  classificar,
  decodificarEntidades,
  lerCsvEasyJur,
  type AndamentoExistente,
  type LinhaEasyJur,
  type ProcessoCadastrado,
} from './easyjur-andamentos'

const CABECALHO = '"ID";"Cliente";"Processo";"Responsavel";"Tipo Andamento";"Status Andamento";"Descricao";"Data";"Leitura";'

const processos: ProcessoCadastrado[] = [
  { id: 'p1', numero_processo: '5000001-11.2024.8.13.0024' },
  { id: 'p2', numero_processo: '5000002-22.2024.8.13.0024' },
  { id: 'p3a', numero_processo: '5000003-33.2024.8.13.0024' },
  { id: 'p3b', numero_processo: '5000003-33.2024.8.13.0024' },
]

const linha = (extra: Partial<LinhaEasyJur> = {}): LinhaEasyJur => ({
  arquivo: '(15)', linha: 2, id: '1001', cliente: 'CLIENTE X', processo: '5000001-11.2024.8.13.0024', responsavel: 'FULANO',
  tipo: 'Andamento do Tribunal', status: 'LIDO', descricao: 'Juntada de petição.', data: '2026-03-10', leitura: '2026-03-11', ...extra,
})
const existente = (extra: Partial<AndamentoExistente> = {}): AndamentoExistente => ({
  id: 'a1', processo_id: 'p1', data: '2026-03-10', titulo: 'Andamento do Tribunal', descricao: 'Juntada de petição.', easyjur_id: null, ...extra,
})

describe('lerCsvEasyJur', () => {
  it('lê ponto e vírgula, aspas, quebra de linha dentro do campo e converte as datas', () => {
    const csv = `${CABECALHO}\r\n"77";"CLI";"5000001-11.2024.8.13.0024";"FULANO";"Andamento do Tribunal";"LIDO";"linha 1\r\nlinha 2; com ponto e vírgula";"12/02/2026";"05/12/2025"\r\n`
    const [l] = lerCsvEasyJur(csv, '(15)')
    expect(l).toMatchObject({ id: '77', processo: '5000001-11.2024.8.13.0024', tipo: 'Andamento do Tribunal', status: 'LIDO', data: '2026-02-12', leitura: '2025-12-05', arquivo: '(15)' })
    expect(l.descricao).toBe('linha 1\r\nlinha 2; com ponto e vírgula')
  })

  it('data vazia ou inválida vira null (nunca inventa data)', () => {
    const csv = `${CABECALHO}\n"1";"C";"5000001-11.2024.8.13.0024";"";"";"PENDENTE";"";"";"";\n`
    expect(lerCsvEasyJur(csv, '(14)')[0]).toMatchObject({ data: null, leitura: null, descricao: '', tipo: '' })
  })
})

describe('decodificarEntidades / chaveDeComparacao', () => {
  it('entende entidades HTML sem o ponto e vírgula, como o EasyJur exporta', () => {
    expect(decodificarEntidades('N&AtildeO VAMOS RECORRER &sect 4&ordm, CPC')).toBe('NÃO VAMOS RECORRER § 4º, CPC')
  })

  it('a chave ignora espaços, maiúsculas, acentos, entidades e o prefixo de data, mas só para comparar', () => {
    const a = chaveDeComparacao('26/03/2026 - Julgamento às 09 horas, N&AtildeO  houve')
    const b = chaveDeComparacao('julgamento as 09 horas,  não houve')
    expect(a).toBe(b)
    expect(chaveDeComparacao('Texto A')).not.toBe(chaveDeComparacao('Texto B'))
  })
})

describe('classificar', () => {
  it('texto idêntico na mesma data e processo: duplicada confirmada', () => {
    const [r] = classificar([linha()], processos, [existente()])
    expect(r).toMatchObject({ classe: 'duplicada_confirmada', detalhe: 'texto idêntico', existenteId: 'a1' })
  })

  it('diferença só de formatação: duplicada confirmada, com a ressalva', () => {
    const [r] = classificar([linha({ descricao: 'JUNTADA DE PETICAO' })], processos, [existente()])
    expect(r.classe).toBe('duplicada_confirmada')
    expect(r.detalhe).toBe('idêntico após normalizar (só formatação)')
  })

  it('mesmo ID do EasyJur já gravado: já importado (o ID manda)', () => {
    const [r] = classificar([linha({ descricao: 'texto totalmente diferente' })], processos, [existente({ easyjur_id: '1001', descricao: 'outro texto' })])
    expect(r.classe).toBe('ja_importado')
  })

  it('sem nada parecido: novo, com o texto original intacto', () => {
    const original = 'Protocolada manifestação.  N&AtildeO recorrer'
    const [r] = classificar([linha({ descricao: original })], processos, [existente({ descricao: 'Assunto sem relação alguma' })])
    expect(r.classe).toBe('novo')
    expect(r.linha.descricao).toBe(original)
  })

  it('mesma data e texto só parecido: dúvida (não considera duplicada)', () => {
    const base = 'Juntada de petição requerendo a expedição de alvará em favor do exequente.'
    const [r] = classificar([linha({ descricao: base + ' Prazo de 15 dias.' })], processos, [existente({ descricao: base })])
    expect(r.classe).toBe('duvidosa')
    expect(r.detalhe).toMatch(/mesma data e texto parecido/)
  })

  it('mesmo texto já existe em outra data: dúvida', () => {
    const [r] = classificar([linha({ data: '2026-03-12' })], processos, [existente()])
    expect(r.classe).toBe('duvidosa')
    expect(r.detalhe).toMatch(/outra data/)
  })

  it('o EasyJur traz 2 iguais e a base tem 1: o primeiro é confirmado, o segundo vai para revisão', () => {
    const rs = classificar([linha({ id: '1' }), linha({ id: '2' })], processos, [existente()])
    expect(rs.map(r => r.classe)).toEqual(['duplicada_confirmada', 'duvidosa'])
  })

  it('o EasyJur traz 2 iguais e a base não tem nenhum: os dois são novos (IDs diferentes)', () => {
    const rs = classificar([linha({ id: '1' }), linha({ id: '2' })], processos, [])
    expect(rs.map(r => r.classe)).toEqual(['novo', 'novo'])
  })

  it('número de processo que não existe: sem vínculo', () => {
    expect(classificar([linha({ processo: '9999999-99.2024.8.13.0001' })], processos, [])[0].classe).toBe('sem_vinculo')
  })

  it('número cadastrado em mais de um processo: dúvida, nunca escolhe um', () => {
    const [r] = classificar([linha({ processo: '5000003-33.2024.8.13.0024' })], processos, [])
    expect(r.classe).toBe('duvidosa')
    expect(r.detalhe).toMatch(/repetido/)
  })

  it('acha o processo pelos dígitos quando a pontuação difere', () => {
    const [r] = classificar([linha({ processo: '5000001112024813.0024' })], processos, [])
    expect(r.processoId).toBe('p1')
  })

  it('linha sem data e sem texto (só descreve o processo): sem andamento', () => {
    expect(classificar([linha({ data: null, descricao: '', tipo: '' })], processos, [])[0].classe).toBe('sem_andamento')
  })

  it('só tipo e data, sem texto: novo sem texto, ou dúvida se já há o mesmo tipo na data', () => {
    expect(classificar([linha({ descricao: '', tipo: 'Baixa Definitiva' })], processos, [])[0].classe).toBe('novo_sem_texto')
    expect(classificar([linha({ descricao: '', tipo: 'Baixa Definitiva' })], processos, [existente({ titulo: 'Baixa Definitiva', descricao: 'Arquivado.' })])[0].classe).toBe('duvidosa')
  })

  it('é idempotente: depois de importar, rodar de novo não acha nada novo', () => {
    const primeira = classificar([linha()], processos, [])
    expect(primeira[0].classe).toBe('novo')
    const gravado = existente({ id: 'novo1', easyjur_id: '1001', descricao: primeira[0].linha.descricao })
    expect(classificar([linha()], processos, [gravado])[0].classe).toBe('ja_importado')
  })
})

describe('decodificarEntidades: números fora do intervalo Unicode', () => {
  it('não lança erro e deixa o trecho como está', () => {
    expect(decodificarEntidades('a &#99999999999 b')).toBe('a &#99999999999 b')
    expect(decodificarEntidades('x &#1114112; y')).toBe('x &#1114112; y')
    expect(decodificarEntidades('x &#55296; y')).toBe('x &#55296; y')
    expect(decodificarEntidades('ok &#231;')).toBe('ok ç')
  })
})
