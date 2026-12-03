import { NextResponse } from 'next/server'
import { apiGuard } from '@/lib/auth/api-guard'
import { gerarPecaPdfBytes } from '@/lib/documentos-pecas/pdf'
import {
  assinantesProcuracaoPF,
  camposFaltantesProcuracaoPF,
  corpoProcuracaoPF,
  localDataProcuracaoPF,
  mencionaCitacao,
  type DadosProcuracaoPF,
} from '@/lib/documentos-pecas/procuracao-pf'
import { validarCpf } from '@/lib/monitoramento-clientes/documento'

const slug = (v: string) =>
  v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'cliente'

const str = (v: unknown, max = 600): string => (typeof v === 'string' ? v.slice(0, max) : '')

// Gera o PDF da procuração de PF com os dados preenchidos na tela. Sem IA e sem custo.
export async function POST(request: Request) {
  const auth = await apiGuard(['advogado', 'gerente', 'socio'])
  if (auth instanceof NextResponse) return auth

  const b = await request.json().catch(() => null) as Record<string, unknown> | null
  if (!b) return NextResponse.json({ error: 'Dados inválidos.' }, { status: 400 })

  // Dados lidos por IA só viram procuração depois de conferidos na tela.
  if (b.lidoPorIA === true && b.confirmouRevisao !== true) {
    return NextResponse.json({ error: 'Confirme que os dados foram conferidos com os documentos antes de gerar.' }, { status: 400 })
  }

  const dados: DadosProcuracaoPF = {
    nome: str(b.nome, 200),
    nacionalidade: str(b.nacionalidade, 60),
    estadoCivil: str(b.estadoCivil, 60),
    profissao: str(b.profissao, 80),
    cpf: str(b.cpf, 20),
    rg: str(b.rg, 40),
    endereco: str(b.endereco, 400),
    cidade: str(b.cidade, 80),
    uf: str(b.uf, 2),
    poderesEspecificos: str(b.poderesEspecificos, 500),
    acao: str(b.acao, 300),
    processo: str(b.processo, 60),
    parteContraria: str(b.parteContraria, 300),
  }

  const faltam = camposFaltantesProcuracaoPF(dados)
  if (faltam.length) return NextResponse.json({ error: `Faltam dados: ${faltam.join(', ')}.` }, { status: 422 })
  if (!validarCpf(dados.cpf)) return NextResponse.json({ error: 'CPF inválido. Confira os números.' }, { status: 422 })
  if (mencionaCitacao(dados.poderesEspecificos)) {
    return NextResponse.json({ error: 'A procuração não leva poder para receber citação. Retire esse trecho dos poderes específicos.' }, { status: 422 })
  }

  const bytes = await gerarPecaPdfBytes({
    titulo: 'PROCURAÇÃO',
    paragrafos: [corpoProcuracaoPF(dados)],
    localData: localDataProcuracaoPF(dados),
    assinantes: assinantesProcuracaoPF(dados),
  })

  return new NextResponse(Buffer.from(bytes), {
    status: 200,
    headers: {
      'content-type': 'application/pdf',
      'content-disposition': `attachment; filename="procuracao-${slug(dados.nome)}.pdf"`,
      'cache-control': 'no-store',
    },
  })
}
