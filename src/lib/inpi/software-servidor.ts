import type { UserRole } from '@/types'
import { TIPO_SOFTWARE, chaveNumeroSoftware } from './software'

// Mesmas permissões do restante do módulo INPI.
export const VER_SOFTWARE: UserRole[] = ['estagiario', 'comercial', 'administrativo', 'advogado', 'gerente', 'socio']
export const EDITAR_SOFTWARE: UserRole[] = ['administrativo', 'advogado', 'gerente', 'socio']

export const SELECT_SOFTWARE = '*, cliente:clientes!cliente_id(id, nome, email, telefone, celular)'
export const DUPLICADO = 'Já existe um registro de software com esse número de processo.'

type Db = { from: (t: string) => any } // eslint-disable-line @typescript-eslint/no-explicit-any

export async function numeroJaCadastrado(db: Db, numero: string, ignorarId?: string): Promise<boolean> {
  const { data } = await db.from('inpi_processos').select('id, numero_processo').eq('tipo', TIPO_SOFTWARE)
  const chave = chaveNumeroSoftware(numero)
  return ((data ?? []) as { id: string; numero_processo: string }[]).some(p => p.id !== ignorarId && chaveNumeroSoftware(p.numero_processo) === chave)
}
