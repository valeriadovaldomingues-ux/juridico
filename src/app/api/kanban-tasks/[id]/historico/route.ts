import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { apiGuard } from '@/lib/auth/api-guard'
import type { UserRole } from '@/types'

const ALLOWED: UserRole[] = ['estagiario', 'comercial', 'administrativo', 'advogado', 'gerente', 'socio']

/** GET /api/kanban-tasks/:id/historico — histórico de movimentação de um card */
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await apiGuard(ALLOWED)
  if (auth instanceof NextResponse) return auth

  const { id } = await params
  if (!id) return NextResponse.json({ error: 'ID ausente' }, { status: 400 })

  const supabase = await createClient()

  const { data, error } = await supabase
    .from('kanban_historico')
    .select('*')
    .eq('task_id', id)
    .order('created_at', { ascending: false })

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  // Os nomes vêm de perfis_equipe (função do banco aberta a toda a equipe). Ler a tabela de perfis direto só
  // funciona para sócio e gerente: para os demais, o autor sumia e a tela escrevia "Sistema" em vez de quem mexeu.
  const { data: equipe } = await supabase.rpc('perfis_equipe')
  const perfis = new Map((equipe ?? []).map((p: { id: string; nome: string; cor_kanban: string | null }) => [p.id, p]))
  const perfil = (pid: string | null) => (pid ? perfis.get(pid) ?? null : null)
  const comNomes = (data ?? []).map(h => ({
    ...h,
    usuario: perfil(h.usuario_id),
    de_responsavel: perfil(h.de_responsavel_id),
    para_responsavel: perfil(h.para_responsavel_id),
  }))
  return NextResponse.json(comNomes)
}
