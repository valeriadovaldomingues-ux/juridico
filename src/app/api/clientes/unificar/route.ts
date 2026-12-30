import { NextResponse } from 'next/server'
import { apiGuard } from '@/lib/auth/api-guard'
import { createServiceClient } from '@/lib/supabase/service'
import { PAPEIS_UNIFICACAO, UUID, type ItemHistorico, type Previa } from '@/lib/clientes/unificacao'

export const dynamic = 'force-dynamic'

type Db = ReturnType<typeof createServiceClient>

const erro = (mensagem: string, status = 400) => NextResponse.json({ error: mensagem }, { status })

/** Troca o código de responsável/dono pelo nome, para a tela não mostrar identificadores. */
async function comNomes(db: Db, previa: Previa): Promise<Previa> {
  const fontes = { responsavel_id: 'profiles', dono_id: 'clientes' } as const
  for (const [campo, tabela] of Object.entries(fontes)) {
    const divergencia = previa.divergencias.find(d => d.campo === campo)
    const ids = [divergencia?.fica, divergencia?.sai, previa.preencher[campo]].filter(Boolean) as string[]
    if (ids.length === 0) continue
    const { data } = await db.from(tabela).select('id, nome').in('id', ids)
    const nomes = new Map((data ?? []).map(l => [l.id as string, l.nome as string]))
    if (divergencia) {
      divergencia.fica = nomes.get(divergencia.fica as string) ?? divergencia.fica
      divergencia.sai = nomes.get(divergencia.sai as string) ?? divergencia.sai
    }
    if (previa.preencher[campo]) previa.preencher[campo] = nomes.get(previa.preencher[campo] as string) ?? previa.preencher[campo]
  }
  return previa
}

/** Para quem não é sócio: sem o valor das horas, e avisa já na prévia o bloqueio do portal. */
async function paraNaoSocio(db: Db, previa: Previa, ids: string[]): Promise<Previa> {
  delete previa.horas_faturadas?.valor
  const { data, error } = await db.from('portal_acessos').select('id').in('cliente_id', ids).eq('ativo', true).limit(1)
  if (error) throw new Error(error.message)
  if (data?.length) previa.bloqueios.push('Um destes cadastros tem acesso ao portal do cliente: só sócio pode unificar.')
  return previa
}

async function historico(db: Db): Promise<ItemHistorico[]> {
  const { data, error } = await db.from('clientes_unificacoes')
    .select('id, feito_em, feito_por, cliente_fica, cliente_sai, movidos, desfeito_em')
    .order('feito_em', { ascending: false }).limit(50)
  if (error) throw new Error(error.message)
  const linhas = data ?? []
  if (linhas.length === 0) return []
  const [clientes, pessoas] = await Promise.all([
    db.from('clientes').select('id, nome').in('id', linhas.flatMap(l => [l.cliente_fica, l.cliente_sai])),
    db.from('profiles').select('id, nome').in('id', linhas.map(l => l.feito_por)),
  ])
  const nome = new Map([...(clientes.data ?? []), ...(pessoas.data ?? [])].map(l => [l.id as string, l.nome as string]))
  return linhas.map(l => ({
    id: l.id, feito_em: l.feito_em, desfeito_em: l.desfeito_em,
    por: nome.get(l.feito_por) ?? '', fica: nome.get(l.cliente_fica) ?? '', sai: nome.get(l.cliente_sai) ?? '',
    movidos: Object.fromEntries(Object.entries((l.movidos ?? {}) as Record<string, unknown[]>).map(([k, ids]) => [k.split('.')[0], ids.length])),
  }))
}

/** ?fica=&sai= devolve a prévia (nada é gravado); sem parâmetros, o histórico. */
export async function GET(req: Request) {
  const auth = await apiGuard(PAPEIS_UNIFICACAO)
  if (auth instanceof NextResponse) return auth
  const params = new URL(req.url).searchParams
  const fica = params.get('fica'), sai = params.get('sai')
  const db = createServiceClient()

  if (!fica && !sai) {
    try {
      return NextResponse.json({ historico: await historico(db) })
    } catch (e) {
      return erro((e as Error).message, 500)
    }
  }
  if (!UUID.test(fica ?? '') || !UUID.test(sai ?? '')) return erro('Escolha os dois cadastros.')
  const { data, error } = await db.rpc('unificacao_prever', { p_fica: fica, p_sai: sai })
  if (error) return erro(error.message)
  let previa = data as Previa
  if (auth.role !== 'socio') previa = await paraNaoSocio(db, previa, [fica!, sai!])
  return NextResponse.json({ previa: await comNomes(db, previa) })
}

export async function POST(req: Request) {
  const auth = await apiGuard(PAPEIS_UNIFICACAO)
  if (auth instanceof NextResponse) return auth
  const corpo = await req.json().catch(() => null)
  if (!corpo || !UUID.test(corpo.fica ?? '') || !UUID.test(corpo.sai ?? '') || typeof corpo.codigo !== 'string') {
    return erro('Pedido inválido.')
  }
  if (corpo.confirmo !== true) return erro('Marque a confirmação de que é o mesmo cliente.')

  const { data, error } = await createServiceClient().rpc('unificar_clientes', {
    p_fica: corpo.fica, p_sai: corpo.sai, p_escolhas: corpo.escolhas ?? {}, p_usuario: auth.userId, p_codigo: corpo.codigo,
  })
  if (error) return erro(error.message)
  return NextResponse.json({ id: data })
}
