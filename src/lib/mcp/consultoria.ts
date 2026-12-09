// Consultoria não é processo: não tem número, não tem parte contrária e não entra na lista de Processos.
// O trabalho de consultoria é registrado como horas do cliente (lancar_horas, com cliente_id e sem processo)
// e aparece em Horas e nos relatórios. Regra da Valéria, 09/12/2026.

export function erroConsultoriaComoProcesso(titulo: string, numeroProcesso: string | null | undefined): string | null {
  const temNumero = (numeroProcesso ?? '').replace(/\D/g, '') !== ''
  if (temNumero || !/consultoria/i.test(titulo)) return null
  return 'Consultoria não é processo e não deve ser cadastrada em Processos. Registre o trabalho como horas do cliente com lancar_horas (informe cliente_id e deixe processo_id vazio); ele aparece em Horas e nos relatórios.'
}
