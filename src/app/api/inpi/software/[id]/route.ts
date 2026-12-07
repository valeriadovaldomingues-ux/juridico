import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { apiGuard } from '@/lib/auth/api-guard'
import { isUUID } from '@/lib/portal/validate'
import { removeFileFromStorage } from '@/lib/central-arquivos/storage'
import { TIPO_SOFTWARE, certificadoDoRegistro, validarSoftware } from '@/lib/inpi/software'
import { DUPLICADO, EDITAR_SOFTWARE, SELECT_SOFTWARE, numeroJaCadastrado } from '@/lib/inpi/software-servidor'

type Ctx = { params: Promise<{ id: string }> }

// PATCH /api/inpi/software/[id] — só alcança registros de software (nunca uma marca).
export async function PATCH(req: NextRequest, { params }: Ctx) {
  const auth = await apiGuard(EDITAR_SOFTWARE)
  if (auth instanceof NextResponse) return auth
  const { id } = await params
  if (!isUUID(id)) return NextResponse.json({ error: 'Registro inválido.' }, { status: 400 })

  const v = validarSoftware(await req.json().catch(() => null))
  if ('erro' in v) return NextResponse.json({ error: v.erro }, { status: 400 })

  const supabase = await createClient()
  if (await numeroJaCadastrado(supabase, v.dados.numero_processo, id)) return NextResponse.json({ error: DUPLICADO }, { status: 409 })

  const { data, error } = await supabase
    .from('inpi_processos')
    .update(v.dados)
    .eq('id', id)
    .eq('tipo', TIPO_SOFTWARE)
    .select(SELECT_SOFTWARE)
    .maybeSingle()
  if (error) return NextResponse.json({ error: error.code === '23505' ? DUPLICADO : error.message }, { status: error.code === '23505' ? 409 : 500 })
  if (!data) return NextResponse.json({ error: 'Registro de software não encontrado.' }, { status: 404 })
  return NextResponse.json(data)
}

// DELETE — só sócio; apaga também o certificado anexado.
export async function DELETE(_req: NextRequest, { params }: Ctx) {
  const auth = await apiGuard(['socio'])
  if (auth instanceof NextResponse) return auth
  const { id } = await params
  if (!isUUID(id)) return NextResponse.json({ error: 'Registro inválido.' }, { status: 400 })

  const supabase = await createClient()
  const { data, error } = await supabase.from('inpi_processos').delete().eq('id', id).eq('tipo', TIPO_SOFTWARE).select('certificado_path').maybeSingle()
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  if (!data) return NextResponse.json({ error: 'Registro de software não encontrado.' }, { status: 404 })
  if (certificadoDoRegistro(data.certificado_path, id)) await removeFileFromStorage(data.certificado_path)
  return new NextResponse(null, { status: 204 })
}
