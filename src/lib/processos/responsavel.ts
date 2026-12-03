// O advogado responsável de todo processo é um dos sócios: a Valéria (padrão) ou o Cristiano.
// O segundo campo, "quem cuida do caso" (processos.advogado_caso_id), diz quem toca o processo no dia a dia.

export const ADVOGADO_RESPONSAVEL_ID = 'a7eccddf-443a-408d-be21-23a285093fca'
export const ADVOGADO_RESPONSAVEL_NOME = 'Valéria do Val'

export const CRISTIANO_ID = '2027c26e-a4fa-4195-99b4-992550163024'
export const CRISTIANO_NOME = 'Cristiano Pessoa'

/** Quem pode ser a advogada/o advogado responsável pelo processo (o primeiro é o padrão). */
export const RESPONSAVEIS_PERMITIDOS = [
  { id: ADVOGADO_RESPONSAVEL_ID, nome: ADVOGADO_RESPONSAVEL_NOME },
  { id: CRISTIANO_ID, nome: CRISTIANO_NOME },
] as const

export function responsavelPermitido(id: string | null | undefined): boolean {
  return RESPONSAVEIS_PERMITIDOS.some(r => r.id === id)
}

/** Quem recebe o trabalho do processo (agenda, assinatura de e-mail): quem cuida do caso, senão a responsável. */
export function quemCuidaOuResponsavel(p: { advogado_caso_id?: string | null; advogado_responsavel_id?: string | null }): string | null {
  return p.advogado_caso_id ?? p.advogado_responsavel_id ?? null
}
