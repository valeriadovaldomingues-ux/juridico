'use client'

import { useEffect, useId, useState } from 'react'
import { Search } from 'lucide-react'
import { destacarTrecho, rotuloPapeis, type SugestaoNome } from '@/lib/processos/sugestoes'

interface Props {
  valor: string
  onMudar: (valor: string) => void
  /** Enter sem sugestão marcada: pesquisa o texto em tudo. */
  onPesquisar: () => void
  /** Escolheu um nome: mostra só os processos dele. */
  onEscolher: (nome: string) => void
}

export default function BuscaComSugestoes({ valor, onMudar, onPesquisar, onEscolher }: Props) {
  const id = useId()
  const termo = valor.trim()
  const [resposta, setResposta] = useState<{ termo: string; itens: SugestaoNome[] }>({ termo: '', itens: [] })
  const [aberta, setAberta] = useState(false)
  const [marcada, setMarcada] = useState(-1)

  useEffect(() => {
    if (!aberta || termo.length < 2) return
    const controle = new AbortController()
    const espera = setTimeout(async () => {
      try {
        const res = await fetch(`/api/processos/sugestoes?q=${encodeURIComponent(termo)}`, { signal: controle.signal })
        setResposta({ termo, itens: res.ok ? await res.json() : [] })
        setMarcada(-1)
      } catch { /* digitou de novo ou falhou a rede: a busca normal continua funcionando */ }
    }, 200)
    return () => { clearTimeout(espera); controle.abort() }
  }, [aberta, termo])

  // Só mostra sugestões do texto que está na caixa agora (nunca de uma digitação anterior).
  const itens = aberta && resposta.termo === termo && termo.length >= 2 ? resposta.itens : []

  function escolher(nome: string) {
    setAberta(false)
    onEscolher(nome)
  }

  function teclar(e: React.KeyboardEvent) {
    if (e.key === 'ArrowDown' && itens.length) { e.preventDefault(); setMarcada(m => (m + 1) % itens.length) }
    else if (e.key === 'ArrowUp' && itens.length) { e.preventDefault(); setMarcada(m => (m <= 0 ? itens.length - 1 : m - 1)) }
    else if (e.key === 'Escape') setAberta(false)
    else if (e.key === 'Enter') {
      if (itens[marcada]) escolher(itens[marcada].nome)
      else { setAberta(false); onPesquisar() }
    }
  }

  return (
    <div className="relative flex-1 min-w-[220px]">
      <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#a8b3c4]" />
      <input
        value={valor}
        onChange={(e) => { onMudar(e.target.value); setAberta(true) }}
        onKeyDown={teclar}
        onBlur={() => setAberta(false)}
        placeholder="Título, cliente, parte, CPF ou CNPJ…"
        role="combobox"
        aria-expanded={itens.length > 0}
        aria-controls={`${id}-lista`}
        aria-activedescendant={itens[marcada] ? `${id}-${marcada}` : undefined}
        autoComplete="off"
        className="w-full pl-8 pr-3 py-2 text-[13px] bg-white border border-[var(--color-border)] rounded-xl outline-none focus:border-[var(--color-copper)] focus:ring-2 focus:ring-[var(--color-copper)]/10 placeholder:text-[var(--color-ink-3)] text-[var(--color-ink)] transition-all"
      />
      {itens.length > 0 && (
        <div className="absolute left-0 right-0 top-full mt-1.5 z-50 min-w-[320px] bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] shadow-[0_14px_34px_rgba(13,34,53,0.16)] overflow-hidden">
          <ul id={`${id}-lista`} role="listbox" className="max-h-[320px] overflow-y-auto py-1">
            {itens.map((s, i) => {
              const [antes, trecho, depois] = destacarTrecho(s.nome, termo)
              return (
                <li
                  key={s.nome}
                  id={`${id}-${i}`}
                  role="option"
                  aria-selected={i === marcada}
                  // mousedown (e não click) para escolher antes de a caixa perder o foco
                  onMouseDown={(e) => { e.preventDefault(); escolher(s.nome) }}
                  onMouseEnter={() => setMarcada(i)}
                  className={`cursor-pointer px-3 py-2 ${i === marcada ? 'bg-[var(--color-petrol-light)]' : ''}`}
                >
                  <p className="text-[13px] text-[var(--color-ink)] leading-snug">
                    {antes}<strong className="font-semibold text-[var(--color-petrol)]">{trecho}</strong>{depois}
                  </p>
                  <p className="text-[11px] text-[var(--color-ink-3)] mt-0.5">
                    {rotuloPapeis(s.papeis)} · {s.processos} processo{s.processos !== 1 ? 's' : ''}
                  </p>
                </li>
              )
            })}
          </ul>
          <p className="px-3 py-1.5 border-t border-[var(--color-border)] text-[11px] text-[var(--color-ink-3)]">
            Clique no nome para ver os processos dele, ou tecle Enter para pesquisar o texto em tudo.
          </p>
        </div>
      )}
    </div>
  )
}
