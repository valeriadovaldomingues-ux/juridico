'use client'

import { useCallback, useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { MAX_BYTES, type Anexo, type Comentario } from '@/lib/kanban/conversa-tipos'
import type { KanbanHistoricoEntry } from '@/types/kanban'

type Eu = { id: string; role: string }

const mensagem = async (r: Response) => ((await r.json().catch(() => null)) as { error?: string } | null)?.error ?? 'Não foi possível concluir. Tente de novo.'

/** Comentários, anexos e atividade de um cartão que já existe (`taskId` nulo = cartão novo). */
export function useConversa(taskId: string | null, onContagem?: (comentarios: number, anexos: number) => void) {
  const [comentarios, setComentarios] = useState<Comentario[]>([])
  const [anexos, setAnexos] = useState<Anexo[]>([])
  const [atividade, setAtividade] = useState<KanbanHistoricoEntry[]>([])
  const [eu, setEu] = useState<Eu | null>(null)
  const [carregando, setCarregando] = useState(!!taskId)
  const [avisoComentario, setAvisoComentario] = useState('')
  const [avisoAnexo, setAvisoAnexo] = useState('')
  const [enviando, setEnviando] = useState('')

  const recarregar = useCallback(async () => {
    if (!taskId) return
    try {
      const [c, h] = await Promise.all([fetch(`/api/kanban-tasks/${taskId}/comentarios`), fetch(`/api/kanban-tasks/${taskId}/historico`)])
      if (c.ok) {
        const d = await c.json() as { comentarios: Comentario[]; anexos: Anexo[]; eu: Eu }
        setComentarios(d.comentarios); setAnexos(d.anexos); setEu(d.eu)
        onContagem?.(d.comentarios.length, d.anexos.length)
      } else setAvisoComentario(await mensagem(c))
      if (h.ok) { const d = await h.json(); setAtividade(Array.isArray(d) ? d : []) }
    } catch {
      setAvisoComentario('Sem conexão. Feche o cartão e abra de novo.')
    } finally {
      setCarregando(false)
    }
  }, [taskId, onContagem])

  useEffect(() => { void recarregar() }, [recarregar])

  const comentar = useCallback(async (texto: string) => {
    setAvisoComentario('')
    const r = await fetch(`/api/kanban-tasks/${taskId}/comentarios`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ texto }) }).catch(() => null)
    if (!r?.ok) { setAvisoComentario(r ? await mensagem(r) : 'Sem conexão. O texto continua na caixa.'); return false }
    await recarregar()
    return true
  }, [taskId, recarregar])

  const apagarComentario = useCallback(async (id: string) => {
    if (!window.confirm('Apagar este comentário? Não dá para desfazer.')) return
    const r = await fetch(`/api/kanban-tasks/${taskId}/comentarios?comentarioId=${id}`, { method: 'DELETE' })
    if (!r.ok) setAvisoComentario(await mensagem(r))
    await recarregar()
  }, [taskId, recarregar])

  const enviarArquivos = useCallback(async (arquivos: File[]) => {
    setAvisoAnexo('')
    const base = `/api/kanban-tasks/${taskId}/anexos`
    for (const arquivo of arquivos) {
      if (arquivo.size > MAX_BYTES) { setAvisoAnexo(`${arquivo.name} passa de 50 MB.`); continue }
      setEnviando(arquivo.name)
      try {
        const pedido = await fetch(base, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ nome: arquivo.name, tamanho: arquivo.size, tipo: arquivo.type }) })
        if (!pedido.ok) { setAvisoAnexo(await mensagem(pedido)); continue }
        const d = await pedido.json() as { bucket: string; caminho: string; token: string; anexoId: string }
        const { error } = await createClient().storage.from(d.bucket).uploadToSignedUrl(d.caminho, d.token, arquivo, { contentType: arquivo.type || 'application/octet-stream' })
        if (error) { setAvisoAnexo(`Não consegui enviar ${arquivo.name}.`); continue }
        const fim = await fetch(base, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ anexoId: d.anexoId }) })
        if (!fim.ok) setAvisoAnexo(await mensagem(fim))
      } catch {
        setAvisoAnexo(`Não consegui enviar ${arquivo.name}.`)
      }
    }
    setEnviando('')
    await recarregar()
  }, [taskId, recarregar])

  const apagarAnexo = useCallback(async (a: Anexo) => {
    if (!window.confirm(`Apagar o anexo "${a.nome}"? O arquivo é removido e não dá para desfazer.`)) return
    const r = await fetch(`/api/kanban-tasks/${taskId}/anexos?anexoId=${a.id}`, { method: 'DELETE' })
    if (!r.ok) setAvisoAnexo(await mensagem(r))
    await recarregar()
  }, [taskId, recarregar])

  return { comentarios, anexos, atividade, eu, carregando, avisoComentario, avisoAnexo, enviando, comentar, apagarComentario, enviarArquivos, apagarAnexo }
}
