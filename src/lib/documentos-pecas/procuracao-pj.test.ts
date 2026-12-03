import { describe, expect, it } from 'vitest'
import { PDFDocument } from 'pdf-lib'
import {
  assinantesProcuracaoPJ,
  camposFaltantesProcuracaoPJ,
  corpoProcuracaoPJ,
  localDataProcuracao,
  pluralizarCargo,
  trechoProcesso,
  trechoRepresentacao,
  type DadosProcuracaoPJ,
} from './procuracao-pj'
import { gerarPecaPdfBytes } from './pdf'

// Dados fictícios (nenhum cliente real).
const base: DadosProcuracaoPJ = {
  razaoSocial: 'EMPRESA EXEMPLO COMERCIAL LTDA.',
  cnpj: '11.222.333/0001-81',
  sede: 'Rua 10, Quadra 5, Lote 2, Setor Central, Goiânia/GO, CEP 74000-000',
  cidade: 'Goiânia',
  uf: 'GO',
  representantes: [{ nome: 'Fulano de Tal Exemplo', cargo: 'administrador' }],
  acao: 'Ação de Execução Extrajudicial',
  processo: '0000000-00.2026.8.09.0051',
  parteContraria: 'Beltrana Exemplo da Silva',
}

describe('corpo da procuração de PJ (modelo do escritório)', () => {
  it('monta o parágrafo único na ordem do modelo', () => {
    const t = corpoProcuracaoPJ(base)
    expect(t.startsWith('EMPRESA EXEMPLO COMERCIAL LTDA., pessoa jurídica de direito privado, inscrita no CNPJ sob o nº 11.222.333/0001-81, com sede na Rua 10, Quadra 5, Lote 2, Setor Central, Goiânia/GO, CEP 74000-000, neste ato representada por seu administrador, Fulano de Tal Exemplo, por este instrumento particular de PROCURAÇÃO, nomeia e constitui seus bastantes procuradores os advogados Cristiano Pessoa Sousa')).toBe(true)
    expect(t).toContain('sob o nº 88.465, brasileiro, casado, e Valéria Ferreira do Val Domingues Pessoa')
    expect(t).toContain('sob o nº 98.185, brasileira, casada, ambos com endereço profissional à Rua Gonçalves Dias, nº 874, 8º andar, bairro Savassi – Belo Horizonte/MG')
    expect(t).toContain('fazer levantamentos e depósitos, desistir, conjunta ou separadamente, tudo em defesa dos legítimos interesses do outorgante, especialmente na Ação de Execução Extrajudicial, autos nº 0000000-00.2026.8.09.0051, movido em face de Beltrana Exemplo da Silva.')
    expect(t).not.toContain('citações')
  })

  it('sem dados do processo: termina nos legítimos interesses do outorgante', () => {
    const t = corpoProcuracaoPJ({ ...base, acao: '', processo: '', parteContraria: '' })
    expect(t.endsWith('tudo em defesa dos legítimos interesses do outorgante.')).toBe(true)
  })

  it('trecho do processo aceita preenchimento parcial', () => {
    expect(trechoProcesso({ processo: '123' })).toBe(', autos nº 123')
    expect(trechoProcesso({ acao: 'Ação X', parteContraria: 'Fulano' })).toBe(', especialmente na Ação X, movido em face de Fulano')
    expect(trechoProcesso({})).toBe('')
  })
})

describe('representação', () => {
  it('um representante usa o cargo informado (padrão: administrador)', () => {
    expect(trechoRepresentacao({ representantes: [{ nome: 'A' }] })).toBe('neste ato representada por seu administrador, A')
    expect(trechoRepresentacao({ representantes: [{ nome: 'A', cargo: 'Sócio-Administrador' }] })).toBe('neste ato representada por seu sócio-administrador, A')
  })
  it('dois representantes: plural, e "em conjunto" só quando o contrato exige', () => {
    const reps = [{ nome: 'A', cargo: 'administrador' }, { nome: 'B', cargo: 'administrador' }]
    expect(trechoRepresentacao({ representantes: reps })).toBe('neste ato representada por seus administradores, A e B')
    expect(trechoRepresentacao({ representantes: reps, assinaturaConjunta: true })).toBe('neste ato representada por seus administradores, A e B, em conjunto')
  })
  it('cargos diferentes: "representantes legais"; sem ninguém: marcador a preencher', () => {
    expect(trechoRepresentacao({ representantes: [{ nome: 'A', cargo: 'diretor' }, { nome: 'B', cargo: 'administrador' }] })).toContain('seus representantes legais, A e B')
    expect(trechoRepresentacao({ representantes: [] })).toContain('[informar representante]')
  })
  it('pluraliza cargos compostos', () => {
    expect(pluralizarCargo('administrador')).toBe('administradores')
    expect(pluralizarCargo('sócio-administrador')).toBe('sócios-administradores')
    expect(pluralizarCargo('diretor')).toBe('diretores')
  })
})

describe('data e assinatura', () => {
  it('usa a cidade do outorgante, com dia 1 em ordinal', () => {
    expect(localDataProcuracao({ cidade: 'Goiânia', uf: 'go' }, new Date(2026, 11, 1))).toBe('Goiânia/GO, 1º de dezembro de 2026.')
    expect(localDataProcuracao({ cidade: 'Goiânia', uf: 'GO' }, new Date(2026, 11, 15))).toBe('Goiânia/GO, 15 de dezembro de 2026.')
  })
  it('sem cidade cai em Belo Horizonte/MG', () => {
    expect(localDataProcuracao({}, new Date(2026, 0, 5))).toBe('Belo Horizonte/MG, 5 de janeiro de 2026.')
  })
  it('assinatura: razão social + (nome do representante), um bloco por representante', () => {
    expect(assinantesProcuracaoPJ(base)).toEqual([{ nome: 'EMPRESA EXEMPLO COMERCIAL LTDA.', linha2: '(Fulano de Tal Exemplo)' }])
    expect(assinantesProcuracaoPJ({ ...base, representantes: [{ nome: 'A' }, { nome: 'B' }] })).toHaveLength(2)
  })
  it('lista o que falta', () => {
    expect(camposFaltantesProcuracaoPJ(base)).toEqual([])
    expect(camposFaltantesProcuracaoPJ({ ...base, cnpj: '', representantes: [] })).toEqual(['CNPJ', 'representante'])
  })
})

describe('PDF', () => {
  it('gera o PDF com assinaturas empilhadas sem erro', async () => {
    const dados: DadosProcuracaoPJ = { ...base, representantes: [{ nome: 'A Exemplo' }, { nome: 'B Exemplo' }, { nome: 'C Exemplo' }] }
    const bytes = await gerarPecaPdfBytes({
      titulo: 'PROCURAÇÃO',
      paragrafos: [corpoProcuracaoPJ(dados)],
      localData: localDataProcuracao(dados),
      assinantes: assinantesProcuracaoPJ(dados),
      assinaturasEmpilhadas: true,
    })
    const doc = await PDFDocument.load(bytes)
    expect(doc.getPageCount()).toBeGreaterThanOrEqual(1)
  })
})

describe('regra do escritório: procuração nunca leva poder para receber citação', () => {
  it('nem a procuração de PJ nem a de cliente (PF/PJ cadastrado) mencionam citação', async () => {
    const { corpoProcuracao } = await import('./procuracao')
    const cliente = { nome: 'FULANO EXEMPLO', tipo_pessoa: 'pf', cpf_cnpj: '529.982.247-25', rg: 'MG-1', nacionalidade: 'brasileiro', estado_civil: 'solteiro', profissao: null, socio_representante: null, endereco: 'Rua A', numero: '1', complemento: null, bairro: 'Centro', cidade: 'BH', uf: 'MG', cep: '30000-000' }
    expect(corpoProcuracao(cliente)).not.toMatch(/cita[çc]/i)
    expect(corpoProcuracaoPJ(base)).not.toMatch(/cita[çc]/i)
  })
  it('o modelo DOCX descarta "receber citação" dos poderes especiais', async () => {
    const { modeloProcuracao } = await import('../documentos/modelos/procuracao')
    const { DADOS_DOCUMENTO_VAZIO } = await import('../documentos/schema')
    const linhas = modeloProcuracao({ ...DADOS_DOCUMENTO_VAZIO, poderesProcuracao: ['Receber citação', 'Transigir'] }).join('\n')
    expect(linhas).toContain('Transigir')
    expect(linhas).not.toMatch(/citaç/i)
  })
})
