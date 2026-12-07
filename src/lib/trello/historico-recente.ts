// Enquanto o Trello ainda estiver ligado, cada sincronização traz também os comentários e anexos novos de lá.
// Nunca derruba a sincronização: se falhar, tenta de novo na próxima.
import { BUCKET_ANEXOS, type Db } from '@/lib/kanban/conversa'
import { copiarArquivos, importarHistorico } from './historico'
import { fonteDoTrello } from './historico-api'

const JANELA_DIAS = 3

/* eslint-disable-next-line @typescript-eslint/no-explicit-any -- cliente de service role */
export async function importarRecentes(servico: any, integrationId: string): Promise<void> {
  try {
    const { data } = await servico.from('trello_integrations').select('board_id, api_key, api_token').eq('id', integrationId).maybeSingle()
    if (!data?.api_token) return
    const fonte = fonteDoTrello(data.board_id, data.api_key, data.api_token)
    const desde = new Date(Date.now() - JANELA_DIAS * 86_400_000).toISOString()
    await importarHistorico(servico as Db, fonte, { desde })
    await copiarArquivos(servico as Db, servico.storage.from(BUCKET_ANEXOS), fonte, { prazoMs: 8_000 })
  } catch (e) {
    console.error('[trello/historico-recente]', e instanceof Error ? e.message : e)
  }
}
