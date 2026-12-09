// Consultoria não é processo: não tem número, não tem parte contrária e não entra na lista de Processos.
// Qualquer consultoria sem processo (de qualquer área) vai para a Agenda (criar_compromisso, tipo consultoria, com cliente)
// e o tempo vai em Horas (lancar_horas). Aparece na Agenda, nas horas e no relatório do cliente. Regra da Valéria, 09/12/2026.

export function erroConsultoriaComoProcesso(titulo: string, numeroProcesso: string | null | undefined): string | null {
  const temNumero = (numeroProcesso ?? '').replace(/\D/g, '') !== ''
  if (temNumero || !/consultoria/i.test(titulo)) return null
  return 'Consultoria sem processo não é cadastrada em Processos. Crie na Agenda com criar_compromisso (tipo consultoria e cliente_id, de buscar_clientes) e lance o tempo com lancar_horas (cliente_id, sem processo_id). Ela aparece na Agenda, nas horas e no relatório do cliente.'
}
