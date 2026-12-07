// Leitura do histórico na API do Trello. A credencial vai no cabeçalho (nunca na URL nem em mensagem de erro).
import type { AnexoTrello, ChecklistTrello, ComentarioTrello, FonteTrello } from './historico'

const BASE = 'https://api.trello.com/1'
const HOSTS = new Set(['trello.com', 'api.trello.com'])
const DOWNLOAD = /^\/1\/cards\/([A-Za-z0-9]+)\/attachments\/([A-Za-z0-9]+)\/download\/[^/]+$/

/** A credencial só pode ir para o download de um anexo: um link qualquer do Trello não serve. */
function lerDownload(url: string) {
  if (!URL.canParse(url)) return null
  const alvo = new URL(url)
  const partes = alvo.protocol === 'https:' && HOSTS.has(alvo.hostname) ? DOWNLOAD.exec(alvo.pathname) : null
  return partes ? { alvo, cardId: partes[1], anexoId: partes[2] } : null
}

/* eslint-disable @typescript-eslint/no-explicit-any -- respostas externas, lidas campo a campo */
export function fonteDoTrello(boardId: string, chave: string, token: string): FonteTrello {
  const cabecalhos = { Authorization: `OAuth oauth_consumer_key="${chave}", oauth_token="${token}"` }
  const ler = async (caminho: string): Promise<any[]> => {
    const r = await fetch(`${BASE}${caminho}`, { headers: cabecalhos, cache: 'no-store' })
    if (!r.ok) throw new Error(`Trello ${r.status}`)
    return r.json()
  }
  /** O Trello devolve no máximo 1000 por vez; `before` pede os anteriores. */
  const paginar = async (caminho: string): Promise<any[]> => {
    const saida: any[] = []
    let antes = ''
    for (let i = 0; i < 100; i++) {
      const parte = await ler(`${caminho}&limit=1000${antes ? `&before=${antes}` : ''}`)
      saida.push(...parte)
      if (parte.length < 1000) break
      antes = parte.reduce((menor: string, x: any) => (x.id < menor ? x.id : menor), parte[0].id)
    }
    return saida
  }
  const desdeQs = (desde?: string) => (desde ? `&since=${encodeURIComponent(desde)}` : '')

  return {
    async comentarios(desde) {
      const acoes = await paginar(`/boards/${boardId}/actions?filter=commentCard,copyCommentCard${desdeQs(desde)}`)
      return acoes.map((a): ComentarioTrello => ({
        id: a.id, cardId: a.data?.card?.id ?? '', texto: a.data?.text ?? '', data: a.date,
        membroId: a.idMemberCreator ?? null, membroNome: a.memberCreator?.fullName ?? 'Trello',
      }))
    },
    async anexos(desde) {
      const montar = (cardId: string, x: any, data: string, membroId: string | null): AnexoTrello => {
        const d = lerDownload(x.url ?? '')
        return {
          id: x.id, cardId, nome: x.name ?? 'anexo', url: x.url ?? '', tamanho: x.bytes ?? null, tipo: x.mimeType || null, data, membroId,
          // As ações recentes não trazem isUpload: vale o endereço, desde que seja o download deste mesmo anexo.
          enviado: x.isUpload ?? (d?.cardId === cardId && d?.anexoId === x.id),
        }
      }
      if (desde) {
        const acoes = await paginar(`/boards/${boardId}/actions?filter=addAttachmentToCard${desdeQs(desde)}`)
        return acoes.filter(a => a.data?.attachment?.url).map(a => montar(a.data?.card?.id ?? '', a.data.attachment, a.date, a.idMemberCreator ?? null))
      }
      const cartoes = await paginar(`/boards/${boardId}/cards/all?fields=id&attachments=true&attachment_fields=id,name,url,bytes,date,mimeType,isUpload,idMember`)
      return cartoes.flatMap(c => (c.attachments ?? []).filter((x: any) => x.url).map((x: any) => montar(c.id, x, x.date, x.idMember ?? null)))
    },
    async checklists() {
      const listas = await ler(`/boards/${boardId}/checklists?fields=name,idCard&checkItem_fields=name,state,pos`)
      return listas.map((l): ChecklistTrello => ({
        id: l.id, cardId: l.idCard, nome: l.name,
        itens: [...(l.checkItems ?? [])].sort((a: any, b: any) => a.pos - b.pos).map((i: any) => ({ nome: i.name, feito: i.state === 'complete' })),
      }))
    },
    async baixar(url) {
      const d = lerDownload(url)
      if (!d) throw new Error('não é um download de anexo do Trello')
      // No redirecionamento para outro domínio o navegador/Node retira o cabeçalho de autorização.
      const r = await fetch(d.alvo, { headers: cabecalhos, cache: 'no-store' })
      if (!r.ok) throw new Error(`Trello ${r.status}`)
      return r.arrayBuffer()
    },
  }
}
