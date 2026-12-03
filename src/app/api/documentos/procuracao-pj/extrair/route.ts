import { NextResponse } from 'next/server'
import { apiGuard } from '@/lib/auth/api-guard'
import { anthropicLerDocumentos, usaAnthropic } from '@/lib/ai/anthropic'
import { mensagemFalhaIA } from '@/lib/ai/erros'
import { PROMPT_CONTRATO_SOCIAL, normalizarExtracaoContratoSocial } from '@/lib/documentos-pecas/contrato-social'

export const maxDuration = 60

// A Vercel limita o corpo da requisição a ~4,5 MB; fica uma folga para o envelope do formulário.
const LIMITE_TOTAL_BYTES = 4 * 1024 * 1024
const MAX_ARQUIVOS = 5
const TIPOS = ['application/pdf', 'image/jpeg', 'image/png']

// Procuração de PJ: lê o contrato social (PDF ou foto, inclusive escaneado) e devolve os dados para CONFERÊNCIA.
// Nada é gravado aqui; o arquivo é enviado à IA só para esta leitura.
export async function POST(request: Request) {
  const auth = await apiGuard(['advogado', 'gerente', 'socio'])
  if (auth instanceof NextResponse) return auth

  if (!usaAnthropic()) {
    return NextResponse.json({ error: 'A leitura por IA não está configurada (falta ANTHROPIC_API_KEY na Vercel).' }, { status: 503 })
  }

  const form = await request.formData().catch(() => null)
  const arquivos = (form?.getAll('arquivos') ?? []).filter((x): x is File => x instanceof File)
  if (arquivos.length === 0) return NextResponse.json({ error: 'Envie o contrato social (PDF, JPG ou PNG).' }, { status: 400 })
  if (arquivos.length > MAX_ARQUIVOS) return NextResponse.json({ error: `Envie no máximo ${MAX_ARQUIVOS} arquivos.` }, { status: 400 })

  const invalido = arquivos.find(f => !TIPOS.includes(f.type))
  if (invalido) return NextResponse.json({ error: `Formato não aceito: ${invalido.name}. Use PDF, JPG ou PNG.` }, { status: 400 })
  if (arquivos.reduce((s, f) => s + f.size, 0) > LIMITE_TOTAL_BYTES) {
    return NextResponse.json({ error: 'Os arquivos somam mais de 4 MB. Envie só as páginas necessárias (cláusulas de administração e a última alteração) ou comprima o PDF.' }, { status: 413 })
  }

  try {
    const leitura = await anthropicLerDocumentos({
      system: PROMPT_CONTRATO_SOCIAL,
      instrucao: 'Leia os documentos anexos e devolva o JSON pedido.',
      arquivos: await Promise.all(arquivos.map(async f => ({ mime: f.type, base64: Buffer.from(await f.arrayBuffer()).toString('base64') }))),
      maxTokens: 2500,
    })
    if (leitura.truncado) return NextResponse.json({ error: 'A resposta da IA veio cortada. Tente enviar menos páginas.' }, { status: 502 })

    let bruto: unknown
    try { bruto = JSON.parse(leitura.json) } catch { return NextResponse.json({ error: 'Não consegui interpretar a resposta da IA. Tente novamente ou preencha à mão.' }, { status: 502 }) }

    return NextResponse.json({
      dados: normalizarExtracaoContratoSocial(bruto),
      // consumo real desta leitura (para acompanhar o custo)
      uso: { entradaTokens: leitura.entradaTokens, saidaTokens: leitura.saidaTokens },
    })
  } catch (err) {
    return NextResponse.json({ error: mensagemFalhaIA(err, 'A IA não conseguiu ler o documento agora. Tente novamente em instantes ou preencha à mão.') }, { status: 502 })
  }
}
