// Toda movimentação de um processo do INPI (manual ou pela RPI) vira um cartão na PLANILHA SEMANAL do Kanban, com
// e-mail para Sidiney e Cristiano (pedido da Valéria em 23/09/2026; até 07/12/2026 o cartão era criado no Trello).

import { createHash } from 'node:crypto'
import { emailConfigurado, enviarEmail, listaDeEmails, textoParaHtml, type EmailSaida } from '@/lib/email/mailer'
import { calculateSimpleSLA } from '@/lib/kanban-sla'

/** Client mínimo aceito (compatível com o client SSR de sessão e o de service role). */
type DbClient = { from: (table: string) => any }  // eslint-disable-line @typescript-eslint/no-explicit-any

const DESTINATARIOS = ['7159f826-7d0a-459a-a847-a0fed678d922', '2027c26e-a4fa-4195-99b4-992550163024'] // Sidiney, Cristiano

export interface NotificarMovimentacaoInput {
  processo: {
    numero_processo: string
    titulo: string
    // O embed clientes!cliente_id vem como objeto ou array de 1, conforme o client tipa a consulta.
    cliente?: { nome: string } | { nome: string }[] | null
  }
  movimentacao: {
    descricao: string
    rpi_data: string
    codigo_despacho?: string | null
    origem: 'rpi_auto' | 'manual'
  }
}

type Enviar = (msg: EmailSaida) => Promise<unknown>

/** Best-effort: nunca lança — a movimentação já foi salva antes desta chamada. */
export async function avisarMovimentacaoInpi(
  db: DbClient,
  { processo, movimentacao }: NotificarMovimentacaoInput,
  opcoes: { email?: Enviar } = {},
): Promise<void> {
  try {
    const cliente = Array.isArray(processo.cliente) ? processo.cliente[0] : processo.cliente
    const titulo = `INPI · ${processo.titulo} (nº ${processo.numero_processo})`
    const descricao = [
      `Movimentação: ${movimentacao.descricao}`,
      movimentacao.codigo_despacho ? `Código: ${movimentacao.codigo_despacho}` : null,
      `Data: ${movimentacao.rpi_data}`,
      `Cliente: ${cliente?.nome ?? '(a preencher)'}`,
      `Origem: ${movimentacao.origem === 'rpi_auto' ? 'RPI automática' : 'Lançamento manual'}`,
    ].filter(Boolean).join('\n')

    const { data: lista } = await db.from('trello_list_mappings').select('trello_list_id, trello_list_name, posicao').ilike('trello_list_name', 'PLANILHA SEMANAL').limit(1).maybeSingle()
    const { data: ultimo } = await db.from('kanban_tasks').select('ordem').eq('status', 'a_fazer').order('ordem', { ascending: false }).limit(1).maybeSingle()
    const chave = movimentacao.codigo_despacho || createHash('sha1').update(movimentacao.descricao).digest('hex').slice(0, 12)
    const sla = calculateSimpleSLA({ tipo: 'tarefa', origem: 'automacao', data: null, status: 'a_fazer', prioridade: 'media' } as Parameters<typeof calculateSimpleSLA>[0])
    const { error } = await db.from('kanban_tasks').insert({
      titulo: titulo.slice(0, 500), descricao, status: 'a_fazer', tipo: 'tarefa', prioridade: 'media',
      trello_list_id: lista?.trello_list_id ?? null, trello_list_nome: lista?.trello_list_name ?? null, trello_list_pos: lista?.posicao ?? null,
      origem: 'automacao', origem_id: `inpi:${processo.numero_processo}:${movimentacao.rpi_data}:${chave}`,
      ordem: ultimo ? ultimo.ordem + 1 : 0, sla_level: sla.sla_level, sla_due_at: sla.sla_due_at, arquivado: false,
    })
    if (error) {
      if (error.code !== '23505') console.error('[inpi->kanban] cartão não criado:', error.message)
      return // 23505 = já avisada
    }

    const enviar = opcoes.email ?? (emailConfigurado() ? enviarEmail : null)
    if (!enviar) return
    const { data: perfis } = await db.from('profiles').select('id, email, ativo').in('id', DESTINATARIOS)
    const emails = DESTINATARIOS.map(id => ((perfis ?? []) as { id: string; email: string; ativo: boolean }[]).find(p => p.id === id && p.ativo)?.email ?? '')
    const { validos } = listaDeEmails(emails)
    if (!validos.length) return
    const texto = `${titulo}\n\n${descricao}\n\nO cartão está na PLANILHA SEMANAL do Kanban.`
    await enviar({ to: validos, subject: `Movimentação no INPI: ${processo.titulo}`, text: texto, html: textoParaHtml(texto) })
  } catch (err) {
    console.error('[inpi->kanban] falha no aviso:', err instanceof Error ? err.message : err)
  }
}
