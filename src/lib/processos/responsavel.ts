// O advogado responsável do processo começa sendo a Valéria (padrão), mas pode ser outro sócio, advogado ou o gerente.
// O segundo campo, "quem cuida do caso" (processos.advogado_caso_id), diz quem toca o processo no dia a dia
// (mesma lista de pessoas: sócios, advogados e gerente).

export const ADVOGADO_RESPONSAVEL_ID = 'a7eccddf-443a-408d-be21-23a285093fca'
export const ADVOGADO_RESPONSAVEL_NOME = 'Valéria do Val'

/** Quem pode ser responsável pelo processo ou cuidar do caso: sócios, advogados e o gerente. */
export const PAPEIS_DO_CASO = ['socio', 'advogado', 'gerente'] as const

export function papelPodeCuidarDoCaso(role: string | null | undefined): boolean {
  return (PAPEIS_DO_CASO as readonly string[]).includes(role ?? '')
}

/** Quem recebe o trabalho do processo (agenda, assinatura de e-mail): quem cuida do caso, senão a responsável. */
export function quemCuidaOuResponsavel(p: { advogado_caso_id?: string | null; advogado_responsavel_id?: string | null }): string | null {
  return p.advogado_caso_id ?? p.advogado_responsavel_id ?? null
}
