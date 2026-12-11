'use client'

import { Cormorant_Garamond } from 'next/font/google'

/**
 * Componente de logo do sistema Pessoa e do Val.
 *
 * Variantes:
 *   - "sidebar"  → logo + nome do sistema (uso na barra lateral)
 *   - "login"    → logo centralizada + nome (uso na tela de login)
 *   - "icon"     → só o ícone/logo, sem texto (uso compacto)
 *   - "complete" → assinatura completa horizontal/vertical conforme asset oficial
 *   - "compact"  → assinatura compacta
 */

// A letra do logo é a mesma do site; é carregada só aqui, o resto do sistema não muda.
const letraDaMarca = Cormorant_Garamond({ subsets: ['latin'], weight: ['500'], display: 'swap' })

type LogoVariant = 'sidebar' | 'login' | 'icon' | 'complete' | 'compact'
type LogoTone = 'dark' | 'light'

const LOGO_SRC = '/logo-pedv-tv.jpeg'
/** Só o P&V, claro e sem fundo (o mesmo do site do escritório): para usar sobre o azul. */
const MONOGRAMA_SRC = '/logo-pv-monograma.png'

function Monograma({ className }: { className: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={MONOGRAMA_SRC} alt="P&V" width={247} height={200} className={className} />
}

function LogoImg({
  className,
  height,
  width,
}: {
  className?: string
  height: number
  width: number
}) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={LOGO_SRC}
      alt="Pessoa e do Val Advocacia"
      width={width}
      height={height}
      className={className}
    />
  )
}

export default function Logo({
  variant = 'sidebar',
  tone = 'dark',
}: {
  variant?: LogoVariant
  tone?: LogoTone
}) {
  const textPrimary = tone === 'light' ? 'text-white' : 'text-[var(--color-ink)]'
  const textAccent = tone === 'light' ? 'text-[var(--color-copper)]' : 'text-[var(--color-gold-muted)]'

  if (variant === 'icon') {
    return (
      <div className="w-9 h-9 rounded-xl border border-[var(--color-copper)]/30 bg-[var(--color-sidebar-deep)] flex items-center justify-center flex-shrink-0 overflow-hidden shadow-sm">
        <LogoImg height={36} width={36} className="h-full w-full object-cover" />
      </div>
    )
  }

  if (variant === 'complete' || variant === 'compact') {
    return (
      <div className="inline-flex items-center gap-3">
        <LogoImg
          height={variant === 'complete' ? 64 : 44}
          width={variant === 'complete' ? 180 : 120}
          className={variant === 'complete' ? 'h-14 w-auto object-contain' : 'h-10 w-auto object-contain'}
        />
      </div>
    )
  }

  if (variant === 'sidebar') {
    // Mesmo desenho do cabeçalho do site: P&V, um traço fino e o nome ao lado.
    return (
      <div className="flex items-center gap-2 md:gap-2.5">
        <Monograma className="h-9 md:h-10 w-auto flex-shrink-0" />
        <div className="flex flex-col leading-none border-l border-white/20 pl-2 md:pl-2.5 whitespace-nowrap">
          <span className={`${letraDaMarca.className} text-white text-[16px] leading-none tracking-wide`}>Pessoa e do Val</span>
          <span className="text-[var(--color-copper)] text-[8.5px] mt-1 tracking-[0.25em] uppercase">Advocacia</span>
        </div>
      </div>
    )
  }

  // variant === 'login'
  return (
    <div className="inline-flex flex-col items-center gap-3">
      <div className="h-20 w-20 rounded-2xl bg-[var(--color-sidebar)] flex items-center justify-center shadow-lg overflow-hidden border border-[var(--color-border)]">
        <Monograma className="h-12 w-auto" />
      </div>
      <div className="text-center">
        <h1 className={`${letraDaMarca.className} text-[24px] leading-none ${textPrimary}`}>Pessoa e do Val</h1>
        <p className={`text-[10px] mt-1 tracking-[0.16em] uppercase ${textAccent}`}>Advocacia</p>
      </div>
    </div>
  )
}
