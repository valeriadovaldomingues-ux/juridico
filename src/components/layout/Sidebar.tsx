'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import {
  LayoutDashboard, Users, Scale, CalendarDays,
  DollarSign, FileText, Bot, Settings, BarChart2, Banknote,
  Upload, Columns, Newspaper, Radar, UserCog, Handshake, ArrowLeftRight, Zap,
  Mail, Scissors, Tv2, X, Stamp, NotebookPen, MessagesSquare, Clock3, ShieldCheck,
  Briefcase, KeyRound, TrendingUp,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import Logo from '@/components/ui/Logo'
import { getAllowedRoutes } from '@/lib/permissions'
import { DESPESAS_EXTRA_USER_IDS } from '@/lib/auth/despesas-acesso'
import type { UserRole } from '@/types'

interface NavItem  { href: string; label: string; icon: React.ElementType }
interface NavGroup { label: string; items: NavItem[] }

const ALL_NAV_GROUPS: NavGroup[] = [
  {
    label: 'Principal',
    items: [
      { href: '/dashboard',  label: 'Dashboard', icon: LayoutDashboard },
      { href: '/clientes',   label: 'Clientes',  icon: Users },
      { href: '/clientes/acesso-portal', label: 'Portal do cliente', icon: KeyRound },
      { href: '/processos',  label: 'Processos', icon: Scale },
      { href: '/inpi',       label: 'INPI',      icon: Stamp },
      { href: '/agenda',     label: 'Agenda',    icon: CalendarDays },
    ],
  },
  {
    label: 'Gestão',
    items: [
      { href: '/kanban',      label: 'Kanban',      icon: Columns    },
      { href: '/reunioes',    label: 'Reuniões PEDV', icon: NotebookPen },
      { href: '/consultorias', label: 'Consultorias', icon: MessagesSquare },
      { href: '/horas',       label: 'Horas',       icon: Clock3     },
      { href: '/publicacoes', label: 'Publicações', icon: Newspaper  },
      { href: '/comercial',   label: 'Comercial',   icon: Handshake  },
      { href: '/crm-socios',  label: 'CRM Cris e Val', icon: Briefcase },
      { href: '/marketing',   label: 'Marketing',   icon: TrendingUp },
      { href: '/financeiro',  label: 'Financeiro',  icon: DollarSign },
      { href: '/financeiro/cobrancas', label: 'Boletos', icon: Banknote },
      { href: '/documentos',  label: 'Documentos',  icon: FileText   },
      { href: '/relatorios',  label: 'Relatórios',  icon: BarChart2  },
      { href: '/importar',    label: 'Importar',    icon: Upload     },
    ],
  },
  {
    label: 'Automação',
    items: [
      { href: '/automacoes',    label: 'Automações',    icon: Zap   },
      { href: '/monitoramento', label: 'Monitoramento', icon: Radar },
      { href: '/monitoramento/clientes', label: 'Clientes monitorados', icon: ShieldCheck },
    ],
  },
  {
    label: 'Inteligência',
    items: [
      { href: '/ia-juridica', label: 'IA Jurídica', icon: Bot },
    ],
  },
  {
    label: 'Integrações',
    items: [
      { href: '/integracoes/trello', label: 'Trello', icon: ArrowLeftRight },
      { href: '/integracoes/gmail',  label: 'Gmail',  icon: Mail },
    ],
  },
  {
    label: 'Ferramentas',
    items: [
      { href: '/ferramentas-pdf', label: 'Ferramentas PDF', icon: Scissors },
      { href: '/tv/painel-diario', label: 'Painel TV Diário', icon: Tv2 },
      { href: '/dashboard/tv', label: 'Dashboard TV', icon: Tv2 },
    ],
  },
  {
    label: 'Administração',
    items: [
      { href: '/configuracoes/usuarios', label: 'Usuários',      icon: UserCog },
      { href: '/configuracoes',          label: 'Configurações', icon: Settings },
    ],
  },
]

interface SidebarProps {
  role:     UserRole
  userId?:  string
  devMode?: boolean
  /** Estado do menu-gaveta no celular. No desktop (md:) a Sidebar ignora
   *  esses dois e fica sempre visível. */
  isOpen?:  boolean
  onClose?: () => void
}

export default function Sidebar({ role, userId, devMode = false, isOpen = false, onClose }: SidebarProps) {
  const pathname = usePathname()
  const allowed  = getAllowedRoutes(role, userId)

  // Exceção pontual por usuário (não por papel) — ver src/lib/auth/despesas-acesso.ts.
  // Sócio já enxerga /financeiro inteiro, então não precisa do atalho extra.
  const temAcessoExtraDespesas = role !== 'socio' && !!userId && DESPESAS_EXTRA_USER_IDS.includes(userId) && !allowed.includes('/financeiro')

  const visibleGroups = ALL_NAV_GROUPS
    .map(group => ({
      ...group,
      items: devMode
        ? group.items
        : group.items.filter(item => allowed.includes(item.href)),
    }))
    .map(group => {
      if (group.label !== 'Gestão' || !temAcessoExtraDespesas) return group
      return { ...group, items: [...group.items, { href: '/financeiro/despesas', label: 'Despesas', icon: Banknote }] }
    })
    .filter(group => group.items.length > 0)

  function isActive(href: string): boolean {
    if (href === '/dashboard')     return pathname === '/dashboard'
    if (href === '/configuracoes') return pathname === '/configuracoes'
    if (href === '/financeiro')    return pathname === '/financeiro'
    if (href === '/clientes')      return pathname.startsWith('/clientes') && !pathname.startsWith('/clientes/acesso-portal')
    if (href === '/monitoramento') return pathname === '/monitoramento'
    return pathname.startsWith(href)
  }

  return (
    <aside
      className={cn(
        'w-[216px] flex-shrink-0 flex flex-col bg-[var(--color-sidebar)] select-none shadow-[8px_0_30px_rgba(8,23,36,0.08)]',
        // Celular: gaveta fixa que desliza da esquerda. Desktop (md:): volta
        // a fazer parte do layout normal, sempre visível, ignorando isOpen.
        'fixed inset-y-0 left-0 z-40 transform transition-transform duration-200 ease-out',
        'md:relative md:inset-auto md:z-auto md:translate-x-0',
        isOpen ? 'translate-x-0' : '-translate-x-full',
      )}
    >

      {/* Logo + fechar (fechar só aparece no celular) */}
      <div className="px-4 pt-5 pb-4 flex items-center justify-between">
        <Logo variant="sidebar" />
        <button
          onClick={onClose}
          className="md:hidden w-7 h-7 flex items-center justify-center rounded-lg text-white/50 hover:text-white hover:bg-white/10 transition-colors"
          aria-label="Fechar menu"
        >
          <X size={16} />
        </button>
      </div>

      {/* Divider dourado sutil */}
      <div className="mx-4 h-px bg-gradient-to-r from-[var(--color-copper)]/35 via-[var(--color-copper)]/10 to-transparent" />

      {/* Navegação */}
      <nav className="flex-1 px-2.5 py-4 overflow-y-auto space-y-5">
        {visibleGroups.map((group) => (
          <div key={group.label}>
            <p className="px-3 mb-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-white/50">
              {group.label}
            </p>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const Icon   = item.icon
                const active = isActive(item.href)
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={cn(
                      'group relative flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] font-medium transition-all duration-150',
                      active
                        ? 'bg-white/[0.10] text-white shadow-[inset_0_0_0_1px_rgba(184,120,74,0.10)]'
                        : 'text-white/72 hover:text-white hover:bg-white/[0.07]'
                    )}
                  >
                    {active && (
                      <span className="absolute left-0 inset-y-[6px] w-[2.5px] rounded-r-full bg-[var(--color-copper)]" />
                    )}
                    <Icon
                      size={14}
                      strokeWidth={active ? 1.75 : 1.5}
                      className={cn(
                        'flex-shrink-0 transition-colors duration-150',
                        active ? 'text-[var(--color-copper)]' : 'text-white/55 group-hover:text-white/80'
                      )}
                    />
                    <span className="flex-1 truncate">{item.label}</span>
                    {active && (
                      <span className="w-1 h-1 rounded-full bg-[var(--color-copper)]/70 flex-shrink-0" />
                    )}
                  </Link>
                )
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Rodapé */}
      <div className="mx-4 h-px bg-white/[0.06]" />
      <div className="px-5 py-3.5">
        <p className="text-[9px] text-white/35 tracking-[0.12em] uppercase">
          P&V · Advocacia
        </p>
      </div>
    </aside>
  )
}
