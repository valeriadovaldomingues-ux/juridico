import { listarEquipe } from '@/lib/equipe/listar'
import { NextRequest, NextResponse } from 'next/server'
import { apiGuard } from '@/lib/auth/api-guard'
import { createClient } from '@/lib/supabase/server'
import { normalizeSearchText } from '@/lib/cnpj'
import type { UserRole } from '@/types'

const ALLOWED: UserRole[] = ['estagiario', 'comercial', 'administrativo', 'advogado', 'gerente', 'socio']

function clampLimit(value: string | null, fallback = 10) {
  const parsed = Number.parseInt(value ?? '', 10)
  if (Number.isNaN(parsed) || parsed <= 0) return fallback
  return Math.min(parsed, 20)
}

export async function GET(req: NextRequest) {
  const auth = await apiGuard(ALLOWED)
  if (auth instanceof NextResponse) return auth

  const q = req.nextUrl.searchParams.get('q')?.trim() ?? ''
  const limit = clampLimit(req.nextUrl.searchParams.get('limit'), 10)
  // Opcional: restringe a certos papéis (ex.: roles=socio,advogado,gerente). Papéis desconhecidos são ignorados.
  const roles = (req.nextUrl.searchParams.get('roles') ?? '').split(',').map(r => r.trim()).filter(r => (ALLOWED as string[]).includes(r))

  // Busca vazia devolve a equipe ativa (campos que listam todo mundo ao abrir, ex.: "Quem cuida do caso").
  // Com 1 letra só continua vazio: quem quer filtrar precisa de ao menos 2.
  if (q.length === 1) {
    return NextResponse.json([])
  }

  try {
    const supabase = await createClient()
    // O e-mail continua vindo da tabela profiles, então só aparece para quem já podia vê-lo.
    const [{ equipe, error }, { data: contatos }] = await Promise.all([
      listarEquipe(supabase),
      supabase.from('profiles').select('id, email').eq('ativo', true),
    ])
    if (error) {
      console.error('[profiles busca]', error)
      return NextResponse.json({ error: error.message }, { status: 500 })
    }
    // Equipe é pequena: filtra aqui, sem acento e em qualquer ordem das palavras ("valeria" acha "Valéria do Val").
    const emails = new Map(((contatos ?? []) as Array<{ id: string; email: string | null }>).map(c => [c.id, c.email]))
    const todos = equipe.map(({ id, nome, role }) => ({ id, nome, role, email: emails.get(id) ?? null }))

    const tokens = normalizeSearchText(q).split(/\s+/).filter(Boolean)
    const data = todos.filter(p => !roles.length || roles.includes(p.role ?? '')).filter(p => {
      const alvo = normalizeSearchText(`${p.nome ?? ''} ${p.email ?? ''} ${p.role ?? ''}`)
      return tokens.every(t => alvo.includes(t))
    }).slice(0, limit)

    return NextResponse.json(data)
  } catch (error) {
    console.error('[profiles busca]', error)
    return NextResponse.json({ error: 'Erro ao buscar profiles' }, { status: 500 })
  }
}
