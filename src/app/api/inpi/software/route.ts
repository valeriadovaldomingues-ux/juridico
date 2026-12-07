import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { apiGuard } from '@/lib/auth/api-guard'
import { TIPO_SOFTWARE, validarSoftware } from '@/lib/inpi/software'
import { DUPLICADO, EDITAR_SOFTWARE, SELECT_SOFTWARE, numeroJaCadastrado } from '@/lib/inpi/software-servidor'

// POST /api/inpi/software — novo registro de programa de computador.
export async function POST(req: NextRequest) {
  const auth = await apiGuard(EDITAR_SOFTWARE)
  if (auth instanceof NextResponse) return auth

  const v = validarSoftware(await req.json().catch(() => null))
  if ('erro' in v) return NextResponse.json({ error: v.erro }, { status: 400 })

  const supabase = await createClient()
  if (await numeroJaCadastrado(supabase, v.dados.numero_processo)) return NextResponse.json({ error: DUPLICADO }, { status: 409 })

  const { data, error } = await supabase
    .from('inpi_processos')
    .insert({ ...v.dados, tipo: TIPO_SOFTWARE, created_by: auth.userId })
    .select(SELECT_SOFTWARE)
    .single()
  if (error) return NextResponse.json({ error: error.code === '23505' ? DUPLICADO : error.message }, { status: error.code === '23505' ? 409 : 500 })
  return NextResponse.json(data, { status: 201 })
}
