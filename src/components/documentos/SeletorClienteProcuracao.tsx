'use client'

import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import SearchableCombobox from '@/components/ui/SearchableCombobox'
import { fetchClienteOptions } from '@/lib/search/remote'
import type { ClienteQualificacao } from '@/lib/documentos-pecas/qualificacao'

/** "Preencher com um cliente do cadastro": busca o cliente e devolve a qualificação para a tela preencher os campos. */
export default function SeletorClienteProcuracao({ tipoEsperado, onCarregar }: { tipoEsperado: 'pf' | 'pj'; onCarregar: (c: ClienteQualificacao) => void }) {
  const [valor, setValor] = useState('')
  const [carregando, setCarregando] = useState(false)
  const [aviso, setAviso] = useState<string | null>(null)

  async function escolher(id: string) {
    setValor(id); setAviso(null)
    if (!id) return
    setCarregando(true)
    try {
      const res = await fetch(`/api/documentos/cliente-qualificacao?id=${encodeURIComponent(id)}`)
      const j = await res.json().catch(() => null) as (ClienteQualificacao & { error?: string }) | null
      if (!res.ok || !j) throw new Error(j?.error ?? 'Não foi possível carregar o cliente.')
      const ehPj = j.tipo_pessoa === 'pj'
      if (tipoEsperado === 'pf' && ehPj) { setAviso('Este cliente é pessoa jurídica. Use "Procuração PJ".'); return }
      if (tipoEsperado === 'pj' && !ehPj) { setAviso('Este cliente é pessoa física. Use "Procuração PF".'); return }
      onCarregar(j)
    } catch (e) {
      setAviso(e instanceof Error ? e.message : 'Erro ao carregar o cliente.')
    } finally { setCarregando(false) }
  }

  return (
    <div>
      <label className="mb-1 flex items-center gap-2 text-[12px] font-semibold text-[#1B2A4E]">
        Preencher com um cliente do cadastro (opcional) {carregando && <Loader2 size={12} className="animate-spin" />}
      </label>
      <SearchableCombobox
        value={valor}
        onChange={v => { void escolher(v) }}
        loadOptions={async query => fetchClienteOptions(query, 10)}
        placeholder="Buscar cliente…"
        searchPlaceholder="Buscar por nome, CPF/CNPJ, telefone ou e-mail"
        helperText="Digite ao menos 2 caracteres. Os campos vêm preenchidos e você pode corrigir."
        emptyText="Digite para buscar clientes."
        noResultsText="Nenhum resultado encontrado."
        allowClear
      />
      {aviso && <p className="mt-1 text-[12px] text-amber-700">{aviso}</p>}
    </div>
  )
}
