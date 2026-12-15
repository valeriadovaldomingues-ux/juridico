import type { Resultado } from './validacao'

// ─────────────────────────────────────────────────────────────────────────────
// Marketing — checklist de conformidade das campanhas (Fase 3 / pendência da Fase 1).
//
// O sistema NÃO aprova nada sozinho e NÃO decide o que é permitido. Ele só guarda a
// conferência feita por uma pessoa (quem marcou e quando) e avisa quando uma campanha
// ativa não tem o checklist completo. A validação jurídica final é sempre humana; os
// itens abaixo são um roteiro de apoio, não um parecer. Conferir o Provimento 205/2021
// do Conselho Federal da OAB e as políticas vigentes de cada plataforma.
// ─────────────────────────────────────────────────────────────────────────────

export const CHECKLIST = [
  { id: 'sem_promessa_resultado', texto: 'A peça não promete resultado nem garante êxito em nenhum processo.' },
  { id: 'sem_valores_gratuidade', texto: 'A peça não divulga valores de honorários, gratuidade, descontos ou promoções.' },
  { id: 'carater_informativo', texto: 'O conteúdo tem caráter informativo, sem sensacionalismo e sem mercantilizar a advocacia.' },
  { id: 'sem_captacao_indevida', texto: 'Não há captação indevida de clientela nem abordagem direta e não solicitada a potenciais clientes.' },
  { id: 'sem_comparacao', texto: 'Não há comparação com outros escritórios ou advogados, nem ataque a terceiros.' },
  { id: 'sigilo_clientes', texto: 'Nenhum cliente, caso ou processo identificável aparece sem autorização expressa.' },
  { id: 'politica_plataforma', texto: 'O anúncio foi conferido contra as políticas vigentes da plataforma onde será veiculado.' },
  { id: 'lgpd_coleta', texto: 'Se houver coleta de dados (formulário, WhatsApp), há aviso de privacidade e base legal definida (LGPD).' },
] as const

export type ItemChecklist = (typeof CHECKLIST)[number]['id']
const IDS: readonly string[] = CHECKLIST.map(i => i.id)

export type SituacaoConformidade = {
  estado: 'pendente' | 'em_andamento' | 'aprovada'
  marcados: number
  total: number
  revisadoPor: string | null
  revisadoEm: string | null
}

const ehObjeto = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

export function situacaoConformidade(conformidade: unknown): SituacaoConformidade {
  const c = ehObjeto(conformidade) ? conformidade : {}
  const itens = ehObjeto(c.itens) ? c.itens : {}
  const marcados = IDS.filter(id => itens[id] === true).length
  return {
    estado: marcados === 0 ? 'pendente' : marcados === IDS.length ? 'aprovada' : 'em_andamento',
    marcados,
    total: IDS.length,
    revisadoPor: typeof c.revisado_por === 'string' ? c.revisado_por : null,
    revisadoEm: typeof c.revisado_em === 'string' ? c.revisado_em : null,
  }
}

export function lerConformidade(corpo: unknown): Resultado<{ itens: Record<string, boolean> }> {
  if (!ehObjeto(corpo) || !ehObjeto(corpo.itens)) return { ok: false, erro: 'Envie os itens do checklist.' }
  const itens: Record<string, boolean> = {}
  for (const [id, v] of Object.entries(corpo.itens)) {
    if (!IDS.includes(id)) return { ok: false, erro: 'Item de checklist desconhecido.' }
    if (typeof v !== 'boolean') return { ok: false, erro: 'Cada item precisa ser marcado (sim) ou desmarcado (não).' }
    itens[id] = v
  }
  return { ok: true, dados: { itens } }
}

export type AlertaConformidade = { campanhaId: string; mensagem: string }

/** Fato, não bloqueio: campanha ativa cujo checklist ainda não foi concluído por uma pessoa. */
export function alertasDeConformidade(
  campanhas: Array<{ id: string; nome: string; status: string; conformidade?: unknown }>,
): AlertaConformidade[] {
  return campanhas
    .filter(c => c.status === 'ativa')
    .map(c => ({ c, s: situacaoConformidade(c.conformidade) }))
    .filter(x => x.s.estado !== 'aprovada')
    .map(({ c, s }) => ({ campanhaId: c.id, mensagem: `"${c.nome}" está ativa e o checklist de conformidade não foi concluído (${s.marcados} de ${s.total} itens conferidos).` }))
}
