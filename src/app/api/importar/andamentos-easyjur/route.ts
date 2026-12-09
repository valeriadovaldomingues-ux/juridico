import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { apiGuard } from '@/lib/auth/api-guard'
import {
  classificar,
  paraRegistroNovo,
  paraRegistroRevisao,
  type AndamentoExistente,
  type LinhaEasyJur,
} from '@/lib/importacao/easyjur-andamentos'

// POST /api/importar/andamentos-easyjur
//
// Body: { linhas: LinhaEasyJur[], simular: boolean, lote: string }
//
// Só sócio. `linhas` é um pedaço dos arquivos do EasyJur, cortado pelo navegador sempre entre processos
// (nunca no meio dos andamentos de um mesmo processo), para a contagem de repetidos continuar correta.
// - simular: classifica contra o banco e devolve o relatório. NÃO grava nada.
// - gravar: grava só os "novos" (função importar_andamentos_easyjur, idempotente pelo ID do EasyJur) e
//   põe dúvidas e registros sem processo na fila de revisão. Nunca altera nem apaga andamento existente.

export const maxDuration = 120

const MAX_LINHAS = 1500
const LOTE_VALIDO = /^easyjur-[0-9]{4}-[0-9]{2}-[0-9]{2}(-[0-9a-z]{1,12})?$/

async function lerTodos<T>(pagina: (de: number, ate: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const todas: T[] = []
  for (let de = 0; ; de += 1000) {
    const { data, error } = await pagina(de, de + 999)
    if (error) throw new Error(error.message)
    todas.push(...(data ?? []))
    if (!data || data.length < 1000) break
  }
  return todas
}

const texto = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '')
const diaOuNulo = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null)

function validarLinhas(bruto: unknown): LinhaEasyJur[] | null {
  if (!Array.isArray(bruto) || bruto.length === 0 || bruto.length > MAX_LINHAS) return null
  return bruto.map(r => ({
    arquivo: texto(r?.arquivo, 20),
    linha: Number.isInteger(r?.linha) ? r.linha : 0,
    id: texto(r?.id, 30).trim(),
    cliente: texto(r?.cliente, 300),
    processo: texto(r?.processo, 60).trim(),
    responsavel: texto(r?.responsavel, 200).trim(),
    tipo: texto(r?.tipo, 200).trim(),
    status: texto(r?.status, 30).trim(),
    descricao: texto(r?.descricao, 200_000),
    data: diaOuNulo(r?.data),
    leitura: diaOuNulo(r?.leitura),
  }))
}

export async function POST(request: NextRequest) {
  const auth = await apiGuard(['socio'])
  if (auth instanceof NextResponse) return auth

  let linhas: LinhaEasyJur[] | null
  let simular = true
  let lote = ''
  try {
    const body = await request.json()
    linhas = validarLinhas(body?.linhas)
    simular = body?.simular !== false // qualquer coisa diferente de false = só simula
    lote = String(body?.lote ?? '')
  } catch {
    return NextResponse.json({ error: 'JSON inválido' }, { status: 400 })
  }
  if (!linhas) return NextResponse.json({ error: `Envie de 1 a ${MAX_LINHAS} linhas.` }, { status: 400 })
  if (!simular && !LOTE_VALIDO.test(lote)) return NextResponse.json({ error: 'Identificador de lote inválido.' }, { status: 400 })

  const supabase = await createClient()

  try {
    const processos = await lerTodos<{ id: string; numero_processo: string | null }>((de, ate) =>
      supabase.from('processos').select('id, numero_processo').order('id').range(de, ate))

    // Pré-classificação só para saber de quais processos buscar andamentos (a classificação final vem depois).
    const pre = classificar(linhas, processos, [])
    const ids = [...new Set(pre.map(c => c.processoId).filter((v): v is string => !!v))]

    // Andamentos existentes só dos processos deste pedaço. Antes da migração a coluna easyjur_id não existe.
    let comColuna = true
    const existentes: AndamentoExistente[] = []
    for (let i = 0; i < ids.length; i += 50) {
      const grupo = ids.slice(i, i + 50)
      const buscar = (colunas: string) => lerTodos<Record<string, unknown>>((de, ate) =>
        supabase.from('processo_andamentos').select(colunas).in('processo_id', grupo).order('id').range(de, ate) as never)
      let rows: Record<string, unknown>[]
      try {
        rows = await buscar('id, processo_id, data_andamento, titulo, descricao, easyjur_id')
      } catch (e) {
        if (!/easyjur_id/.test((e as Error).message)) throw e
        comColuna = false
        rows = await buscar('id, processo_id, data_andamento, titulo, descricao')
      }
      for (const r of rows) {
        existentes.push({
          id: String(r.id),
          processo_id: String(r.processo_id),
          data: String(r.data_andamento).slice(0, 10),
          titulo: String(r.titulo ?? ''),
          descricao: (r.descricao as string | null) ?? null,
          easyjur_id: (r.easyjur_id as string | null | undefined) ?? null,
        })
      }
    }

    const resultado = classificar(linhas, processos, existentes)
    const resumo: Record<string, number> = {}
    for (const c of resultado) resumo[c.classe] = (resumo[c.classe] ?? 0) + 1

    let gravado: { inseridos: number; revisao: number } | null = null
    if (!simular) {
      if (!comColuna) {
        return NextResponse.json({ error: 'O banco ainda não recebeu as colunas do EasyJur. Aplique a migração antes de importar.' }, { status: 409 })
      }
      const novos = resultado.filter(c => (c.classe === 'novo' || c.classe === 'novo_sem_texto') && c.linha.id).map(paraRegistroNovo)
      const revisao = resultado.filter(c => (c.classe === 'duvidosa' || c.classe === 'sem_vinculo') && c.linha.id).map(paraRegistroRevisao)
      const { data, error } = await supabase.rpc('importar_andamentos_easyjur', { p_lote: lote, p_novos: novos, p_revisao: revisao })
      if (error) return NextResponse.json({ error: `Erro ao gravar: ${error.message}` }, { status: 500 })
      gravado = data as { inseridos: number; revisao: number }
    }

    return NextResponse.json({
      simulacao: simular,
      colunasProntas: comColuna,
      resumo,
      gravado,
      itens: resultado.map(c => ({
        arquivo: c.linha.arquivo, linha: c.linha.linha, id: c.linha.id, classe: c.classe, detalhe: c.detalhe,
        processo: c.linha.processo, data: c.linha.data, tipo: c.linha.tipo, existenteId: c.existenteId,
      })),
    })
  } catch (e) {
    return NextResponse.json({ error: `Falha na leitura do banco: ${(e as Error).message}` }, { status: 500 })
  }
}
