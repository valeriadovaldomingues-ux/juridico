import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createServiceClient } from '@/lib/supabase/service'
import { apiGuard } from '@/lib/auth/api-guard'
import { isUUID } from '@/lib/portal/validate'
import { buildCentralArquivosStoragePath, removeFileFromStorage, uploadFileToStorage } from '@/lib/central-arquivos/storage'
import { CENTRAL_ARQUIVOS_BUCKET } from '@/lib/central-arquivos/types'
import { CERTIFICADO_MAX_BYTES, PASTA_CERTIFICADOS, TIPO_SOFTWARE, certificadoDoRegistro } from '@/lib/inpi/software'
import { EDITAR_SOFTWARE, SELECT_SOFTWARE, VER_SOFTWARE } from '@/lib/inpi/software-servidor'

type Ctx = { params: Promise<{ id: string }> }

async function buscar(id: string) {
  const supabase = await createClient()
  const { data } = await supabase.from('inpi_processos').select('id, certificado_path, certificado_nome').eq('id', id).eq('tipo', TIPO_SOFTWARE).maybeSingle()
  return { supabase, registro: data as { id: string; certificado_path: string | null; certificado_nome: string | null } | null }
}

// GET — link temporário (5 min) para baixar o certificado.
export async function GET(_req: NextRequest, { params }: Ctx) {
  const auth = await apiGuard(VER_SOFTWARE)
  if (auth instanceof NextResponse) return auth
  const { id } = await params
  if (!isUUID(id)) return NextResponse.json({ error: 'Registro inválido.' }, { status: 400 })

  const { registro } = await buscar(id)
  // só entrega arquivo da pasta deste registro, ainda que o caminho gravado tenha sido adulterado
  if (!registro || !certificadoDoRegistro(registro.certificado_path, id)) return NextResponse.json({ error: 'Este registro não tem certificado anexado.' }, { status: 404 })
  const { data, error } = await createServiceClient().storage.from(CENTRAL_ARQUIVOS_BUCKET)
    .createSignedUrl(registro.certificado_path, 300, { download: registro.certificado_nome ?? 'certificado.pdf' })
  if (error || !data?.signedUrl) return NextResponse.json({ error: 'Não foi possível gerar o link do certificado.' }, { status: 500 })
  return NextResponse.redirect(new URL(data.signedUrl))
}

// POST — anexa (ou substitui) o certificado em PDF.
export async function POST(req: NextRequest, { params }: Ctx) {
  const auth = await apiGuard(EDITAR_SOFTWARE)
  if (auth instanceof NextResponse) return auth
  const { id } = await params
  if (!isUUID(id)) return NextResponse.json({ error: 'Registro inválido.' }, { status: 400 })

  const arquivo = (await req.formData().catch(() => null))?.get('arquivo')
  if (!(arquivo instanceof File) || !arquivo.size) return NextResponse.json({ error: 'Escolha o PDF do certificado.' }, { status: 400 })
  if (arquivo.size > CERTIFICADO_MAX_BYTES) return NextResponse.json({ error: 'O PDF passa de 4 MB. Envie uma versão menor.' }, { status: 400 })
  const inicio = await arquivo.slice(0, 5).text()
  if (!/\.pdf$/i.test(arquivo.name) || inicio !== '%PDF-') return NextResponse.json({ error: 'O certificado precisa ser um arquivo PDF.' }, { status: 400 })

  const { supabase, registro } = await buscar(id)
  if (!registro) return NextResponse.json({ error: 'Registro de software não encontrado.' }, { status: 404 })

  const anterior = registro.certificado_path
  const pdf = new File([arquivo], arquivo.name, { type: 'application/pdf' })
  const caminho = buildCentralArquivosStoragePath({ originalName: arquivo.name, folderId: id, prefix: PASTA_CERTIFICADOS })
  try {
    await uploadFileToStorage(caminho, pdf)
  } catch {
    return NextResponse.json({ error: 'Não foi possível guardar o arquivo. Tente de novo.' }, { status: 500 })
  }
  const { data, error } = await supabase.from('inpi_processos')
    .update({ certificado_path: caminho, certificado_nome: arquivo.name.slice(0, 200) })
    .eq('id', id).select(SELECT_SOFTWARE).single()
  if (error) {
    await removeFileFromStorage(caminho)
    return NextResponse.json({ error: error.message }, { status: 500 })
  }
  if (certificadoDoRegistro(anterior, id)) await removeFileFromStorage(anterior)
  return NextResponse.json(data)
}
