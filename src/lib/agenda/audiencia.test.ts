import { describe, expect, it } from 'vitest'
import { ehAudienciaOuPericia, erroProcessoDaAudiencia, limparNumeroProcesso, normalizarCamposAudiencia, responsaveisDaAudiencia, rotuloStatusAudiencia, avisoTipoDivergente, carregarEquipe, opcoesDeResponsavel, trocarResponsavel } from './audiencia'

describe('audiência: regras e campos', () => {
  it('audiência e perícia exigem processo; os demais tipos não', () => {
    expect(ehAudienciaOuPericia('audiencia')).toBe(true)
    expect(ehAudienciaOuPericia('pericia')).toBe(true)
    expect(ehAudienciaOuPericia('prazo')).toBe(false)
    expect(erroProcessoDaAudiencia('audiencia', null)).toMatch(/ligadas a um processo/)
    expect(erroProcessoDaAudiencia('pericia', '')).toMatch(/ligadas a um processo/)
    expect(erroProcessoDaAudiencia('audiencia', 'proc-1')).toBeNull()
    expect(erroProcessoDaAudiencia('tarefa', null)).toBeNull()
  })
  it('traduz o status para a pauta', () => {
    expect(rotuloStatusAudiencia('pendente')).toBe('Aberta')
    expect(rotuloStatusAudiencia('cancelado')).toBe('Cancelada')
    expect(rotuloStatusAudiencia('concluido')).toBe('Realizada')
    expect(rotuloStatusAudiencia(null)).toBe('Aberta')
  })
  it('separa os até 2 responsáveis', () => {
    expect(responsaveisDaAudiencia('Valéria / Débora')).toEqual(['Valéria', 'Débora'])
    expect(responsaveisDaAudiencia('Valéria')).toEqual(['Valéria'])
    expect(responsaveisDaAudiencia(null)).toEqual([])
    expect(responsaveisDaAudiencia('A / B / C')).toEqual(['A', 'B'])
  })
  it('limpa o número do processo importado com aspas', () => {
    expect(limparNumeroProcesso('"0011393-89.2026.5.03.0069"')).toBe('0011393-89.2026.5.03.0069')
    expect(limparNumeroProcesso('  ')).toBeNull()
    expect(limparNumeroProcesso(null)).toBeNull()
  })
  it('normaliza tipo, modalidade e local; valor desconhecido vira null', () => {
    expect(normalizarCamposAudiencia({ audiencia_tipo: 'una', audiencia_modalidade: 'virtual', audiencia_local: ' https://zoom.us/x ' }))
      .toEqual({ audiencia_tipo: 'una', audiencia_modalidade: 'virtual', audiencia_local: 'https://zoom.us/x' })
    expect(normalizarCamposAudiencia({ audiencia_tipo: 'qualquer', audiencia_modalidade: 'x', audiencia_local: '   ' }))
      .toEqual({ audiencia_tipo: null, audiencia_modalidade: null, audiencia_local: null })
    expect(normalizarCamposAudiencia({})).toEqual({ audiencia_tipo: null, audiencia_modalidade: null, audiencia_local: null })
  })
})

describe('responsáveis escolhidos em lista', () => {
  it('troca o 1º e o 2º sem embaralhar', () => {
    expect(trocarResponsavel('', 0, 'Ana')).toBe('Ana')
    expect(trocarResponsavel('Ana', 1, 'Bia')).toBe('Ana / Bia')
    expect(trocarResponsavel('Ana / Bia', 0, 'Caio')).toBe('Caio / Bia')
    expect(trocarResponsavel('Ana / Bia', 1, '')).toBe('Ana')
    expect(trocarResponsavel('Ana / Bia', 0, '')).toBe('Bia')
    expect(trocarResponsavel('Ana', 1, 'Ana')).toBe('Ana')
  })
  it('mantém na lista o nome antigo que não é de nenhum usuário', () => {
    expect(opcoesDeResponsavel(['Ana', 'Bia'], 'Valéria')).toEqual(['Valéria', 'Ana', 'Bia'])
    expect(opcoesDeResponsavel(['Ana', 'Bia'], 'Bia')).toEqual(['Ana', 'Bia'])
    expect(opcoesDeResponsavel(['Ana'], '')).toEqual(['Ana'])
  })
})

describe('equipe para escolher o responsável', () => {
  // A tabela de perfis só deixa advogado e estagiário verem o próprio cadastro; a função da equipe mostra todos.
  it('vem da função perfis_equipe, em ordem alfabética', async () => {
    const chamadas: string[] = []
    const banco = { rpc: async (nome: string) => { chamadas.push(nome); return { data: [{ nome: 'Tuane' }, { nome: 'Ágata' }, { nome: 'Breno' }], error: null } } }
    expect(await carregarEquipe(banco)).toEqual(['Ágata', 'Breno', 'Tuane'])
    expect(chamadas).toEqual(['perfis_equipe'])
  })
  it('sem resposta do banco, a lista fica vazia', async () => {
    expect(await carregarEquipe({ rpc: async () => ({ data: null, error: { message: 'falhou' } }) })).toEqual([])
  })
})

describe('aviso de audiência cadastrada com outro tipo', () => {
  it('avisa quando o texto fala em audiência ou perícia e o tipo é outro', () => {
    expect(avisoTipoDivergente('tarefa', 'Preparar', 'Audiência de instrução às 10h')).toContain('audiência')
    expect(avisoTipoDivergente('tarefa', 'PERICIA médica', '')).toContain('perícia')
  })
  it('não avisa quando o tipo já está certo ou o texto não fala disso', () => {
    expect(avisoTipoDivergente('audiencia', 'Audiência', '')).toBeNull()
    expect(avisoTipoDivergente('pericia', 'Perícia', '')).toBeNull()
    expect(avisoTipoDivergente('tarefa', 'Ligar para o cliente', 'sobre o contrato')).toBeNull()
  })
  it('em prazo, só avisa se o título falar (prazo ligado a audiência é comum na descrição)', () => {
    expect(avisoTipoDivergente('prazo', 'Réplica', 'após a audiência')).toBeNull()
    expect(avisoTipoDivergente('prazo', 'Audiência UNA', '')).toContain('audiência')
  })
})
