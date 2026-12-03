import { NextRequest, NextResponse } from 'next/server'
import { apiGuard } from '@/lib/auth/api-guard'
import { createClient } from '@/lib/supabase/server'
import type { ClienteQualificacao } from '@/lib/documentos-pecas/qualificacao'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// Dados de qualificação de um cliente, para preencher a procuração. Só leitura.
export async function GET(req: NextRequest) {
  const auth = await apiGuard(['advogado', 'gerente', 'socio'])
  if (auth instanceof NextResponse) return auth

  const id = req.nextUrl.searchParams.get('id') ?? ''
  if (!UUID.test(id)) return NextResponse.json({ error: 'Cliente inválido.' }, { status: 400 })

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('clientes')
    .select('nome, tipo_pessoa, cpf_cnpj, rg, nacionalidade, estado_civil, profissao, socio_representante, endereco, numero, complemento, bairro, cidade, uf, cep')
    .eq('id', id)
    .maybeSingle()

  if (error) return NextResponse.json({ error: error.message }, { status: 400 })
  if (!data) return NextResponse.json({ error: 'Cliente não encontrado.' }, { status: 404 })
  return NextResponse.json(data as ClienteQualificacao)
}
