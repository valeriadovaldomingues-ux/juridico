import { describe, expect, it } from 'vitest'
import { PDFDocument } from 'pdf-lib'
import {
  assinantesProcuracaoPF,
  camposFaltantesProcuracaoPF,
  corpoProcuracaoPF,
  localDataProcuracaoPF,
  mencionaCitacao,
  type DadosProcuracaoPF,
} from './procuracao-pf'
import { gerarPecaPdfBytes } from './pdf'

// Dados fictícios (nenhum cliente real).
const base: DadosProcuracaoPF = {
  nome: 'Beltrana Exemplo da Silva',
  nacionalidade: 'brasileira',
  estadoCivil: 'casada',
  profissao: 'empresária',
  cpf: '111.444.777-35',
  rg: 'MG-00.000.000',
  endereco: 'Rua Exemplo, nº 10, apto 201, bairro Centro, Belo Horizonte/MG, CEP 30000-000',
}

describe('corpo da procuração de PF', () => {
  it('monta o parágrafo na ordem do modelo do escritório', () => {
    const t = corpoProcuracaoPF(base)
    expect(t.startsWith('Beltrana Exemplo da Silva, brasileira, casada, empresária, portador(a) do CPF/MF nº 111.444.777-35 e RG nº MG-00.000.000, residente e domiciliado(a) na Rua Exemplo')).toBe(true)
    expect(t).toContain('por este instrumento particular de PROCURAÇÃO, nomeia e constitui seus bastantes procuradores os advogados Cristiano Pessoa Sousa')
    expect(t).toContain('conjunta ou separadamente, tudo em defesa dos legítimos interesses do outorgante.')
  })

  it('profissão e RG são opcionais e não deixam vírgula sobrando', () => {
    const t = corpoProcuracaoPF({ ...base, profissao: '', rg: '' })
    expect(t).toContain('brasileira, casada, portador(a) do CPF/MF nº 111.444.777-35, residente')
    expect(t).not.toContain(',,')
  })

  it('poderes específicos e processo entram no fim', () => {
    const t = corpoProcuracaoPF({ ...base, poderesEspecificos: 'assinar acordos;', acao: 'Ação de Cobrança', processo: '0000000-00.2026.8.13.0024', parteContraria: 'Empresa Exemplo Ltda.' })
    expect(t).toContain('do outorgante, em especial para assinar acordos, especialmente na Ação de Cobrança, autos nº 0000000-00.2026.8.13.0024, movido em face de Empresa Exemplo Ltda.')
  })

  it('NUNCA leva poder para receber citação', () => {
    expect(corpoProcuracaoPF(base).toLowerCase()).not.toContain('cita')
    expect(mencionaCitacao('receber citações')).toBe(true)
    expect(mencionaCitacao('Receber CITAÇÃO')).toBe(true)
    expect(mencionaCitacao('assinar acordos')).toBe(false)
  })
})

describe('data, assinatura e campos obrigatórios', () => {
  it('data com cidade informada ou padrão Belo Horizonte/MG', () => {
    expect(localDataProcuracaoPF({ cidade: 'Goiânia', uf: 'go' }, new Date(2026, 11, 1))).toBe('Goiânia/GO, 1º de dezembro de 2026.')
    expect(localDataProcuracaoPF({}, new Date(2026, 11, 3))).toBe('Belo Horizonte/MG, 3 de dezembro de 2026.')
  })
  it('assina só o outorgante, pelo nome', () => {
    expect(assinantesProcuracaoPF(base)).toEqual([{ nome: 'Beltrana Exemplo da Silva' }])
  })
  it('lista o que falta', () => {
    expect(camposFaltantesProcuracaoPF({ ...base, nome: '', cpf: ' ', endereco: '' })).toEqual(['nome completo', 'CPF', 'endereço'])
    expect(camposFaltantesProcuracaoPF(base)).toEqual([])
  })
})

describe('PDF', () => {
  it('gera o PDF no papel timbrado', async () => {
    const bytes = await gerarPecaPdfBytes({
      titulo: 'PROCURAÇÃO',
      paragrafos: [corpoProcuracaoPF(base)],
      localData: localDataProcuracaoPF(base),
      assinantes: assinantesProcuracaoPF(base),
    })
    expect((await PDFDocument.load(bytes)).getPageCount()).toBeGreaterThanOrEqual(1)
  })
})
