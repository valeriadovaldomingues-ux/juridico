import { NextResponse } from 'next/server'
import { apiGuard } from '@/lib/auth/api-guard'
import { gerarPecaPdfBytes } from '@/lib/documentos-pecas/pdf'
import {
  assinantesProcuracaoPJ,
  camposFaltantesProcuracaoPJ,
  corpoProcuracaoPJ,
  localDataProcuracao,
  type DadosProcuracaoPJ,
} from '@/lib/documentos-pecas/procuracao-pj'

const slug = (v: string) =>
  v.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'empresa'

const str = (v: unknown, max = 600): string => (typeof v === 'string' ? v.slice(0, max) : '')

// Gera o PDF da procuração de PJ com os dados JÁ CONFERIDOS na tela. Exige a confirmação de revisão.
export async function POST(request: Request) {
  const auth = await apiGuard(['advogado', 'gerente', 'socio'])
  if (auth instanceof NextResponse) return auth

  const b = await request.json().catch(() => null) as Record<string, unknown> | null
  if (!b) return NextResponse.json({ error: 'Dados inválidos.' }, { status: 400 })
  if (b.confirmouRevisao !== true) {
    return NextResponse.json({ error: 'Confirme que os dados foram conferidos com o contrato social antes de gerar.' }, { status: 400 })
  }

  const representantes = (Array.isArray(b.representantes) ? b.representantes : []).slice(0, 4).map(r => {
    const o = (r && typeof r === 'object' ? r : {}) as Record<string, unknown>
    return { nome: str(o.nome, 200), cargo: str(o.cargo, 60) || undefined }
  })

  const dados: DadosProcuracaoPJ = {
    razaoSocial: str(b.razaoSocial, 250),
    cnpj: str(b.cnpj, 30),
    sede: str(b.sede, 400),
    cidade: str(b.cidade, 80),
    uf: str(b.uf, 2),
    representantes,
    assinaturaConjunta: b.assinaturaConjunta === true,
    acao: str(b.acao, 300),
    processo: str(b.processo, 60),
    parteContraria: str(b.parteContraria, 300),
  }

  const faltam = camposFaltantesProcuracaoPJ(dados)
  if (faltam.length) return NextResponse.json({ error: `Faltam dados: ${faltam.join(', ')}.` }, { status: 422 })

  const bytes = await gerarPecaPdfBytes({
    titulo: 'PROCURAÇÃO',
    paragrafos: [corpoProcuracaoPJ(dados)],
    localData: localDataProcuracao(dados),
    assinantes: assinantesProcuracaoPJ(dados),
    assinaturasEmpilhadas: true,
  })

  return new NextResponse(Buffer.from(bytes), {
    status: 200,
    headers: {
      'content-type': 'application/pdf',
      'content-disposition': `attachment; filename="procuracao-${slug(dados.razaoSocial)}.pdf"`,
      'cache-control': 'no-store',
    },
  })
}
