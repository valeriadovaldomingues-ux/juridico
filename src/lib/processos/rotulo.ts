// Regra única da coluna "Processo" na lista (pedido da Valéria, 09/12/2026):
//  - linha 1: o número do processo ("Sem número" quando não houver);
//  - linha 2: o tipo de ação (o campo "título" do cadastro), já legível.
// Cliente e parte contrária têm colunas próprias. Só exibição: o cadastro não é alterado.

const ASPAS = /^["'“”‘’`]+|["'“”‘’`]+$/g

const ACENTOS: Record<string, string> = {
  acao: 'ação', execucao: 'execução', cobranca: 'cobrança', reclamacao: 'reclamação', indenizacao: 'indenização',
  ordinario: 'ordinário', sumario: 'sumário', alimenticia: 'alimentícia', seguranca: 'segurança', revisao: 'revisão',
  rescisao: 'rescisão', reintegracao: 'reintegração', obrigacao: 'obrigação', declaratoria: 'declaratória',
  anulatoria: 'anulatória', reclamatoria: 'reclamatória', trabalhista: 'trabalhista', homologacao: 'homologação',
  usucapiao: 'usucapião', divorcio: 'divórcio', habeas: 'habeas', medida: 'medida', cautelar: 'cautelar',
  possessoria: 'possessória', consignacao: 'consignação', prestacao: 'prestação', condenacao: 'condenação',
  excecao: 'exceção', nulidade: 'nulidade', administrativo: 'administrativo', juridica: 'jurídica',
  execucao_fiscal: 'execução fiscal', liminar: 'liminar', previdenciaria: 'previdenciária',
}

const limpar = (v: string | null | undefined) => (v ?? '').trim().replace(ASPAS, '').trim()
const soDigitos = (v: string) => v.replace(/\D/g, '')

function legivel(texto: string): string {
  const temMinuscula = /[a-zà-ú]/.test(texto)
  if (temMinuscula) return texto // já está em letras mistas: respeita como foi escrito
  const palavras = texto.toLowerCase().replace(/\b[a-zà-ú]+\b/g, p => ACENTOS[p] ?? p)
  return palavras.charAt(0).toUpperCase() + palavras.slice(1)
}

export interface RotuloProcesso {
  principal: string
  secundario: string | null
  semNumero: boolean
}

export function rotuloProcesso(p: { numero_processo?: string | null; titulo?: string | null }): RotuloProcesso {
  const numero = limpar(p.numero_processo)
  let titulo = limpar(p.titulo)

  const lixo = !titulo
    || /^[-–—_.\s]+$/.test(titulo)
    || /^processo linha \d+$/i.test(titulo)
    || (numero !== '' && soDigitos(titulo) !== '' && soDigitos(titulo) === soDigitos(numero))
  if (lixo) titulo = ''

  return {
    principal: numero || 'Sem número',
    secundario: titulo ? legivel(titulo) : null,
    semNumero: !numero,
  }
}
