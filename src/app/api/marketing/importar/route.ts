import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { exigirSocio, lerJson, respostaErroBanco } from '@/lib/marketing/api'
import { planejarImportacao } from '@/lib/marketing/importacao'

// Importação de gastos por CSV — só sócios.
//   modo "simular": lê o arquivo e devolve o plano (ok / duplicada / erro). Não grava nada.
//   modo "gravar":  REFAZ o plano no servidor (nunca confia no que veio do navegador) e grava só as linhas "ok",
//                   como lançamentos "informado" com fonte "importado_planilha". Linhas com erro ou duplicadas ficam de fora.
const LIMITE_CARACTERES = 2_000_000

export async function POST(req: NextRequest) {
  const auth = await exigirSocio()
  if (auth instanceof NextResponse) return auth
  const corpo = await lerJson(req)
  if (typeof corpo !== 'object' || corpo === null) return NextResponse.json({ error: 'Corpo da requisição inválido.' }, { status: 400 })
  const { csv, modo } = corpo as { csv?: unknown; modo?: unknown }
  if (typeof csv !== 'string' || csv.trim() === '') return NextResponse.json({ error: 'Envie o conteúdo do arquivo CSV.' }, { status: 400 })
  if (csv.length > LIMITE_CARACTERES) return NextResponse.json({ error: 'Arquivo grande demais.' }, { status: 413 })
  if (modo !== 'simular' && modo !== 'gravar') return NextResponse.json({ error: 'Modo inválido.' }, { status: 400 })

  const supabase = await createClient()
  const [camps, invs] = await Promise.all([
    supabase.from('marketing_campanhas').select('id, nome, canal_id'),
    supabase.from('marketing_investimentos').select('campanha_id, data, valor').neq('situacao', 'estornado'),
  ])
  if (camps.error) return respostaErroBanco(camps.error, 'Não foi possível carregar as campanhas.')
  if (invs.error) return respostaErroBanco(invs.error, 'Não foi possível carregar os lançamentos.')

  const campanhas = (camps.data ?? []) as Array<{ id: string; nome: string; canal_id: string }>
  const existentes = ((invs.data ?? []) as Array<{ campanha_id: string | null; data: string; valor: number }>)
    .filter((i): i is { campanha_id: string; data: string; valor: number } => i.campanha_id !== null)
    .map(i => ({ ...i, valor: Number(i.valor) }))

  const plano = planejarImportacao(csv, campanhas, existentes)
  if (!plano.ok) return NextResponse.json({ error: plano.erro }, { status: 400 })
  if (modo === 'simular') return NextResponse.json({ ...plano, gravado: false })

  const canalDe = new Map(campanhas.map(c => [c.id, c.canal_id]))
  const linhas = plano.linhas
    .filter(l => l.status === 'ok' && l.campanha_id && l.data !== null && l.valor !== null)
    .map(l => ({
      campanha_id: l.campanha_id as string,
      canal_id: canalDe.get(l.campanha_id as string) as string,
      data: l.data as string,
      valor: l.valor as number,
      descricao: 'Importado de planilha CSV',
      fonte: 'importado_planilha',
      criado_por: auth.userId,
    }))
  if (linhas.length === 0) return NextResponse.json({ error: 'Nenhuma linha válida para gravar.' }, { status: 400 })

  for (let i = 0; i < linhas.length; i += 500) {
    const { error } = await supabase.from('marketing_investimentos').insert(linhas.slice(i, i + 500))
    if (error) return respostaErroBanco(error, `A importação parou no lançamento ${i + 1}; os anteriores já foram gravados. Rode a simulação de novo: os duplicados serão ignorados.`)
  }
  return NextResponse.json({ ...plano, gravado: true, gravadas: linhas.length }, { status: 201 })
}
