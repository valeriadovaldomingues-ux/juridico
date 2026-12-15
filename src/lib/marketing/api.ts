// ─────────────────────────────────────────────────────────────────────────────
// Marketing — ajudantes compartilhados pelas API routes (/api/marketing/*).
// Fase 1: leitura e escrita só para sócios (a RLS do banco repete a regra).
// ─────────────────────────────────────────────────────────────────────────────

import { NextResponse, type NextRequest } from 'next/server'
import { apiGuard } from '@/lib/auth/api-guard'

export const MENSAGEM_MODULO_NAO_ATIVADO =
  'O módulo Marketing & Inteligência Comercial ainda não foi ativado no banco de dados.'

export interface ErroBanco { code?: string | null; message?: string | null; details?: string | null }

/** Guard único de todas as rotas: sessão válida + conta ativa + sócio. */
export async function exigirSocio() {
  return apiGuard(['socio'])
}

/** Funil comercial (Fase 2): sócios e comercial. As rotas financeiras continuam só de sócio. */
export async function exigirFunil() {
  return apiGuard(['socio', 'comercial'])
}

export async function lerJson(req: NextRequest): Promise<unknown> {
  try { return await req.json() } catch { return null }
}

export function ehTabelaAusente(e: ErroBanco | null | undefined): boolean {
  if (!e) return false
  const msg = `${e.message ?? ''} ${e.details ?? ''}`.toLowerCase()
  return e.code === 'PGRST205' || e.code === '42P01' || (msg.includes('marketing_') && (msg.includes('schema cache') || msg.includes('does not exist')))
}

/** Traduz erro do banco em resposta HTTP sem vazar detalhe interno. */
export function respostaErroBanco(e: ErroBanco, mensagemPadrao: string): NextResponse {
  if (ehTabelaAusente(e)) return NextResponse.json({ error: MENSAGEM_MODULO_NAO_ATIVADO, codigo: 'modulo_nao_ativado' }, { status: 503 })
  if (e.code === '23503') return NextResponse.json({ error: 'Um dos vínculos informados não existe mais.' }, { status: 400 })
  if (e.code === '23514') return NextResponse.json({ error: 'Algum valor informado não é permitido.' }, { status: 400 })
  if (e.code === '23505') return NextResponse.json({ error: 'Já existe um registro com esse nome.' }, { status: 409 })
  if (e.code === '42501') return NextResponse.json({ error: 'Sem permissão para esta operação.' }, { status: 403 })
  return NextResponse.json({ error: mensagemPadrao }, { status: 500 })
}
