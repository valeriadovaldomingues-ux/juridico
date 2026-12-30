import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { apiGuard } from '@/lib/auth/api-guard'
import { classificar, paraCliente, type ClienteExistente, type PessoaEasyJur } from '@/lib/importacao/easyjur-pessoas'

// POST /api/importar/pessoas-easyjur
//
// Body: { pessoas: PessoaEasyJur[], simular: boolean, lote: string }
//
// Só sócio. O navegador já tirou os repetidos do arquivo e manda em pedaços.
// - simular: compara com os clientes cadastrados e devolve o relatório. NÃO grava nada.
// - gravar: insere só as pessoas novas (com a etiqueta do lote) e completa, nos cadastros que já existem,
//   apenas os campos que estavam vazios. Nunca sobrescreve nem apaga nada.

export const maxDuration = 120

const MAX_PESSOAS = 500
const LOTE_VALIDO = /^importado-easyjur-[0-9]{8}(-[0-9a-z]{1,12})?$/
const COLUNAS_EXISTENTES =
  'id, nome, cpf_cnpj, email, telefone, celular, cep, endereco, numero, complemento, bairro, cidade, uf, observacoes, nome_fantasia, rg, nacionalidade, estado_civil, profissao, data_nascimento, tags, tipo_contato'

const CAMPOS: Array<keyof PessoaEasyJur> = [
  'id', 'nome', 'fantasia', 'cpf', 'cnpj', 'rg', 'rgOrgao', 'cidade', 'bairro', 'cep', 'estado', 'complemento', 'numero', 'endereco',
  'tel1', 'tel2', 'cel1', 'cel2', 'email1', 'email2', 'contato', 'aniversario', 'observacoes', 'segmento', 'website', 'status',
  'vinculada', 'profissao', 'nacionalidade', 'estadoCivil', 'genero', 'ctps', 'mae', 'pai', 'tipoPessoa', 'natureza', 'cnae',
]

function validarPessoas(bruto: unknown): PessoaEasyJur[] | null {
  if (!Array.isArray(bruto) || bruto.length === 0 || bruto.length > MAX_PESSOAS) return null
  return bruto.map((r, i) => {
    const p: Record<string, unknown> = { linha: Number.isInteger(r?.linha) ? r.linha : i + 2 }
    for (const c of CAMPOS) p[c] = typeof r?.[c] === 'string' ? (r[c] as string).slice(0, c === 'observacoes' ? 5000 : 500) : ''
    return p as unknown as PessoaEasyJur
  }).filter(p => p.nome.trim() !== '')
}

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

export async function POST(request: NextRequest) {
  const auth = await apiGuard(['socio'])
  if (auth instanceof NextResponse) return auth

  let pessoas: PessoaEasyJur[] | null
  let simular = true
  let lote = ''
  try {
    const body = await request.json()
    pessoas = validarPessoas(body?.pessoas)
    simular = body?.simular !== false // qualquer coisa diferente de false = só simula
    lote = String(body?.lote ?? '')
  } catch {
    return NextResponse.json({ error: 'JSON inválido' }, { status: 400 })
  }
  if (!pessoas || pessoas.length === 0) return NextResponse.json({ error: `Envie de 1 a ${MAX_PESSOAS} pessoas.` }, { status: 400 })
  if (!simular && !LOTE_VALIDO.test(lote)) return NextResponse.json({ error: 'Identificador de lote inválido.' }, { status: 400 })

  const supabase = await createClient()
  const loteParaClassificar = LOTE_VALIDO.test(lote) ? lote : 'importado-easyjur-00000000'

  try {
    const existentes = await lerTodos<ClienteExistente>((de, ate) =>
      supabase.from('clientes').select(COLUNAS_EXISTENTES).is('arquivado_em', null).order('id').range(de, ate) as never)

    const resultado = classificar(pessoas, existentes, loteParaClassificar)
    const resumo: Record<string, number> = {}
    const novosPorTipo: Record<string, number> = {}
    for (const c of resultado) {
      resumo[c.classe] = (resumo[c.classe] ?? 0) + 1
      if (c.classe === 'novo') {
        const tipo = paraCliente(c.pessoa, loteParaClassificar).tipo_contato
        novosPorTipo[tipo] = (novosPorTipo[tipo] ?? 0) + 1
      }
    }

    let gravado: { inseridos: number; atualizados: number } | null = null
    if (!simular) {
      const novos = resultado.filter(c => c.classe === 'novo').map(c => paraCliente(c.pessoa, lote))
      for (let i = 0; i < novos.length; i += 200) {
        const { error } = await supabase.from('clientes').insert(novos.slice(i, i + 200))
        if (error) return NextResponse.json({ error: `Erro ao gravar novos: ${error.message}` }, { status: 500 })
      }
      const completar = resultado.filter(c => c.classe === 'completar' && c.existenteId && c.patch)
      let atualizados = 0
      for (let i = 0; i < completar.length; i += 10) {
        const grupo = completar.slice(i, i + 10)
        const respostas = await Promise.all(grupo.map(c => supabase.from('clientes').update(c.patch!).eq('id', c.existenteId!)))
        const falha = respostas.find(r => r.error)
        if (falha?.error) return NextResponse.json({ error: `Erro ao completar cadastros: ${falha.error.message}` }, { status: 500 })
        atualizados += grupo.length
      }
      gravado = { inseridos: novos.length, atualizados }
    }

    return NextResponse.json({
      simulacao: simular,
      resumo,
      novosPorTipo,
      gravado,
      itens: resultado.map(c => ({ linha: c.pessoa.linha, id: c.pessoa.id, nome: c.pessoa.nome, classe: c.classe, detalhe: c.detalhe })),
    })
  } catch (e) {
    return NextResponse.json({ error: `Falha na leitura do banco: ${(e as Error).message}` }, { status: 500 })
  }
}
