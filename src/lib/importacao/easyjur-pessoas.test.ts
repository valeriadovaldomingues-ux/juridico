import { describe, expect, it } from 'vitest'
import {
  classificar, ehOrgaoJudiciario, formatarDocumento, lerCsvPessoas, normalizarNome, paraCliente, tipoContatoDe, unificar,
  type ClienteExistente, type PessoaEasyJur,
} from './easyjur-pessoas'

const LOTE = 'importado-easyjur-20261209'

function pessoa(extra: Partial<PessoaEasyJur> = {}): PessoaEasyJur {
  return {
    id: '1', linha: 2, nome: 'Maria da Silva', fantasia: '', cpf: '', cnpj: '', rg: '', rgOrgao: '', cidade: '', bairro: '', cep: '',
    estado: '', complemento: '', numero: '', endereco: '', tel1: '', tel2: '', cel1: '', cel2: '', email1: '', email2: '', contato: '',
    aniversario: '', observacoes: '', segmento: '', website: '', status: 'Ativo', vinculada: '', profissao: '', nacionalidade: '',
    estadoCivil: '', genero: '', ctps: '', mae: '', pai: '', tipoPessoa: '', natureza: 'fisica', cnae: '', ...extra,
  }
}
function existente(extra: Partial<ClienteExistente> = {}): ClienteExistente {
  return {
    id: 'e1', nome: 'MARIA DA SILVA', cpf_cnpj: null, email: null, telefone: null, celular: null, cep: null, endereco: null, numero: null,
    complemento: null, bairro: null, cidade: null, uf: null, observacoes: null, nome_fantasia: null, rg: null, nacionalidade: null,
    estado_civil: null, profissao: null, data_nascimento: null, tags: [], ...extra,
  }
}

describe('normalização', () => {
  it('nome: sem acento, caixa alta, espaços e pontuação', () => {
    expect(normalizarNome('  José  da Conceição-Silva. ')).toBe('JOSE DA CONCEICAOSILVA')
  })
  it('documento: formata CPF e CNPJ, recusa o resto', () => {
    expect(formatarDocumento('44858981649')).toBe('448.589.816-49')
    expect(formatarDocumento('22.508.501/0001-16')).toBe('22.508.501/0001-16')
    expect(formatarDocumento('12345')).toBeNull()
    expect(formatarDocumento('')).toBeNull()
  })
})

describe('tipo de contato pelo rótulo do EasyJur', () => {
  it.each([
    ['Cliente', 'cliente'], ['Cliente|Parte Adversa', 'cliente'], ['Parte Adversa', 'parte_contraria'], ['Advogado Adverso', 'parte_contraria'],
    ['', 'comercial'], ['Juiz', 'comercial'], ['Colaborador', 'comercial'], ['Outros', 'comercial'], ['Tipos', 'comercial'],
  ])('%s → %s', (rotulo, esperado) => expect(tipoContatoDe(pessoa({ tipoPessoa: rotulo }))).toBe(esperado))
})

describe('paraCliente', () => {
  it('monta o cadastro com lote, rótulo original e o que não cabe nos campos vai para observações', () => {
    const c = paraCliente(pessoa({
      id: '380051', nome: ' CARLOS HENRIQUE SOUZA GOMES', cpf: '448.589.816-49', tipoPessoa: '|Cliente ', cidade: 'Belo Horizonte', estado: 'mg',
      numero: '0', tel1: '(31) 3332-2060', tel2: '(31) 3427-9679', cel1: '(31) 98402-8671', email1: 'A@B.com ', email2: 'c@d.com',
      contato: 'Wladimir', aniversario: '12/12/1955', observacoes: 'Era sócio.',
    }), LOTE)
    expect(c).toMatchObject({
      nome: 'CARLOS HENRIQUE SOUZA GOMES', tipo_pessoa: 'fisica', cpf_cnpj: '448.589.816-49', tipo_contato: 'cliente', uf: 'MG', numero: null,
      telefone: '(31) 3332-2060', celular: '(31) 98402-8671', email: 'a@b.com', data_nascimento: '1955-12-12', ativo: true, cidade: 'Belo Horizonte',
    })
    expect(c.tags).toEqual([LOTE, 'easyjur:cliente'])
    expect(c.observacoes).toContain('Era sócio.')
    expect(c.observacoes).toContain('(31) 3427-9679')
    expect(c.observacoes).toContain('c@d.com')
    expect(c.observacoes).toContain('Wladimir')
    expect(c.observacoes).toContain('Id 380051')
  })
  it('CNPJ vira jurídica; sem rótulo ganha etiqueta sem-tipo', () => {
    const c = paraCliente(pessoa({ cnpj: '22508501000116', natureza: 'fisica' }), LOTE)
    expect(c.tipo_pessoa).toBe('juridica')
    expect(c.cpf_cnpj).toBe('22.508.501/0001-16')
    expect(c.tags).toContain('easyjur:sem-tipo')
  })
  it('só cliente tem aniversário (parte contrária e juiz não geram aviso de aniversário)', () => {
    expect(paraCliente(pessoa({ tipoPessoa: 'Parte Adversa', aniversario: '01/02/1970' }), LOTE).data_nascimento).toBeNull()
  })
  it('documento com tamanho errado não é gravado, mas fica registrado nas observações', () => {
    const c = paraCliente(pessoa({ cpf: '123.45' }), LOTE)
    expect(c.cpf_cnpj).toBeNull()
    expect(c.observacoes).toContain('123.45')
  })
  it('data de aniversário inválida e UF inválida viram nulo', () => {
    const c = paraCliente(pessoa({ tipoPessoa: 'Cliente', aniversario: '31/02/1999', estado: 'Minas' }), LOTE)
    expect(c.data_nascimento).toBeNull()
    expect(c.uf).toBeNull()
  })
})

describe('unificar o próprio arquivo', () => {
  it('mesmo documento: um só, completando campos vazios com o outro', () => {
    const r = unificar([
      pessoa({ id: '1', nome: 'Ana', cpf: '44858981649', email1: '' }),
      pessoa({ id: '2', nome: 'Ana', cpf: '448.589.816-49', email1: 'ana@x.com', cidade: 'BH' }),
    ])
    expect(r.pessoas).toHaveLength(1)
    expect(r.pessoas[0]).toMatchObject({ email1: 'ana@x.com', cidade: 'BH' })
    expect(r.repetidos).toBe(1)
  })
  it('sem documento, mesmo nome: um só', () => {
    expect(unificar([pessoa({ id: '1', nome: 'João Silva' }), pessoa({ id: '2', nome: 'JOAO  SILVA' })]).pessoas).toHaveLength(1)
  })
  it('mesmo nome com documentos diferentes: são pessoas diferentes', () => {
    expect(unificar([
      pessoa({ id: '1', nome: 'José Silva', cpf: '44858981649' }), pessoa({ id: '2', nome: 'José Silva', cpf: '11144477735' }),
    ]).pessoas).toHaveLength(2)
  })
})

describe('classificar contra o que já existe', () => {
  it('pessoa nova', () => {
    const [r] = classificar([pessoa({ nome: 'Fulano Novo', cpf: '44858981649' })], [existente()], LOTE)
    expect(r.classe).toBe('novo')
  })

  it('mesmo documento: é a mesma pessoa; só completa o que está vazio e nunca sobrescreve', () => {
    const e = existente({ nome: 'MARIA SILVA', cpf_cnpj: '448.589.816-49', email: 'antigo@x.com', cidade: null })
    const [r] = classificar([pessoa({ nome: 'Maria da Silva', cpf: '44858981649', email1: 'novo@x.com', cidade: 'BH', cep: '30000-000' })], [e], LOTE)
    expect(r.classe).toBe('completar')
    expect(r.existenteId).toBe('e1')
    expect(r.patch).toMatchObject({ cidade: 'BH', cep: '30000-000' })
    expect(r.patch).not.toHaveProperty('email')
    expect(r.patch).not.toHaveProperty('nome')
    expect(r.patch).not.toHaveProperty('cpf_cnpj')
  })

  it('mesmo documento e nada a acrescentar: já completo', () => {
    const e = existente({ cpf_cnpj: '448.589.816-49' })
    const [r] = classificar([pessoa({ cpf: '44858981649' })], [e], LOTE)
    expect(r.classe).toBe('ja_completo')
  })

  it('mesmo nome (único) e cadastro sem documento: completa e põe o documento', () => {
    const [r] = classificar([pessoa({ cpf: '44858981649' })], [existente()], LOTE)
    expect(r.classe).toBe('completar')
    expect(r.patch).toMatchObject({ cpf_cnpj: '448.589.816-49' })
  })

  it('mesmo nome mas documento diferente: é outra pessoa (homônimo), entra como nova', () => {
    const [r] = classificar([pessoa({ cpf: '11144477735' })], [existente({ cpf_cnpj: '448.589.816-49' })], LOTE)
    expect(r.classe).toBe('novo')
  })

  it('mesmo nome em mais de um cadastro: ambígua, não mexe e não duplica', () => {
    const [r] = classificar([pessoa({ cpf: '44858981649' })], [existente({ id: 'e1' }), existente({ id: 'e2' })], LOTE)
    expect(r.classe).toBe('ambigua')
    expect(r.existenteId).toBeNull()
  })

  it('sem documento no arquivo e nome já cadastrado: já existe', () => {
    const [r] = classificar([pessoa()], [existente({ cpf_cnpj: '448.589.816-49' })], LOTE)
    expect(['ja_completo', 'completar']).toContain(r.classe)
    expect(r.existenteId).toBe('e1')
  })

  it('o patch marca o lote e guarda o rótulo do EasyJur em etiquetas, sem repetir as que já existem', () => {
    const e = existente({ cpf_cnpj: '448.589.816-49', tags: ['vip'] })
    const [r] = classificar([pessoa({ cpf: '44858981649', tipoPessoa: 'Parte Adversa', cidade: 'BH' })], [e], LOTE)
    expect(r.patch?.tags).toEqual(['vip', 'completado-easyjur-20261209', 'easyjur:parte-adversa'])
  })

  it('observações: só acrescenta o que falta, uma vez', () => {
    const e = existente({ cpf_cnpj: '448.589.816-49', observacoes: 'Texto dela.' })
    const [r] = classificar([pessoa({ cpf: '44858981649', contato: 'Fulano de Tal' })], [e], LOTE)
    expect(r.patch?.observacoes).toContain('Texto dela.')
    expect(r.patch?.observacoes).toContain('Fulano de Tal')
    const e2 = existente({ cpf_cnpj: '448.589.816-49', observacoes: String(r.patch?.observacoes) })
    const [r2] = classificar([pessoa({ cpf: '44858981649', contato: 'Fulano de Tal' })], [e2], LOTE)
    expect(r2.patch?.observacoes).toBeUndefined()
  })
})

describe('lerCsvPessoas', () => {
  it('lê o arquivo do EasyJur (separador ;) e ignora linha em branco', () => {
    const csv = 'Id;Nome;Apelido/Nome Fantasia;CPF;CNPJ;Cidade;Tipo Pessoa;Natureza\r\n380051; CARLOS ;;448.589.816-49;;Belo Horizonte;|Cliente ;fisica\r\n\r\n'
    const r = lerCsvPessoas(csv)
    expect(r).toHaveLength(1)
    expect(r[0]).toMatchObject({ id: '380051', nome: 'CARLOS', cpf: '448.589.816-49', cidade: 'Belo Horizonte', tipoPessoa: '|Cliente', natureza: 'fisica', linha: 2 })
  })
  it('arquivo sem a coluna Nome não é de pessoas', () => {
    expect(lerCsvPessoas('Id;Titulo\r\n1;x\r\n')).toEqual([])
  })
})

describe('órgãos do Judiciário não são pessoas', () => {
  it.each([
    '1a. VARA DO TRABALHO DE BETIM',
    '9ª VARA CÍVEL DA COMARCA DE BELO HORIZONTE',
    '5ª VARA FEDERAL DE EXECUÇÃO FISCAL DO AMAZONAS',
    'VARA DE REGISTROS PÚBLICOS',
    '1º JUIZADO ESPECIAL CIVEL DA COMARCA DE CONGONHAS',
    'JUIZADO ESPECIAL',
    '2ª UNIDADE JURISDICIONAL CÍVEL DE BELO HORIZONTE',
    '1ª UNIDADE JURISDICIONAL CÍVEL',
    'JUÍZO DA 3ª VARA',
    'Juízo de Direito de Contagem',
    '5ª CAMARA CIVEL DO TRIBUNAL DE JUSTIÇA DE MINAS GERAIS',
    'TRIBUNAL REGIONAL DO TRABALHO DA 3ª REGIÃO',
    '2ª TURMA RECURSAL DOS JUIZADOS ESPECIAIS',
    'FORUM LAFAYETE',
    'FORO CENTRAL CÍVEL',
    'CEJUSC DE BELO HORIZONTE',
  ])('%s é órgão', nome => expect(ehOrgaoJudiciario(nome)).toBe(true))

  it.each([
    'João Câmara da Silva',
    'Câmara Municipal de Teófilo Otoni',
    'COMISSÃO DE FORMATURA DO CURSO DE ODONTOLOGIA DA FACULDADE PROMOVE TURMA NOITE',
    'Maria Vara Nascimento Amaral',
    'Forum Contabilidade Ltda',
    'Guilherme Esch de Rueda',
    'PROCURADORIA REGIONAL DO TRABALHO EM BELO HORIZONTE',
    'CARTORIO GOIANA',
    'STAR IMPORTAÇÃO E DISTRIBUIÇÃO LTDA.',
    '',
  ])('%s continua sendo pessoa', nome => expect(ehOrgaoJudiciario(nome)).toBe(false))

  it('fica fora da importação: não é novo, não completa cadastro e aparece no relatório', () => {
    const r = classificar(
      [pessoa({ nome: '40ª VARA DO TRABALHO DE BELO HORIZONTE', tipoPessoa: '|Juiz' }), pessoa({ id: '2', nome: 'Fulano Novo', cpf: '44858981649' })],
      [existente({ nome: '40ª VARA DO TRABALHO DE BELO HORIZONTE' })], LOTE,
    )
    expect(r[0].classe).toBe('orgao_judiciario')
    expect(r[0].existenteId).toBeNull()
    expect(r[0].patch).toBeUndefined()
    expect(r[1].classe).toBe('novo')
  })

  it('unificar não junta órgão com pessoa', () => {
    expect(unificar([pessoa({ id: '1', nome: '1ª VARA CÍVEL' }), pessoa({ id: '2', nome: '1ª Vara Cível' })]).pessoas).toHaveLength(1)
  })
})
