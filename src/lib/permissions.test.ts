import { describe, expect, it } from 'vitest'
import { ALLOWED_ROUTES, can, getAllowedRoutes, roleCanAccessRoute } from './permissions'
import { canAnalyzeWithAurora } from './central-arquivos'

describe('Ferramentas PDF permissioning', () => {
  it('exibe Ferramentas PDF apenas para perfis internos', () => {
    expect(ALLOWED_ROUTES.socio).toContain('/ferramentas-pdf')
    expect(ALLOWED_ROUTES.gerente).toContain('/ferramentas-pdf')
    expect(ALLOWED_ROUTES.advogado).toContain('/ferramentas-pdf')
    expect(ALLOWED_ROUTES.administrativo).toContain('/ferramentas-pdf')
    expect(ALLOWED_ROUTES.estagiario).toContain('/ferramentas-pdf')
    expect(ALLOWED_ROUTES.comercial).toContain('/ferramentas-pdf')
    expect(ALLOWED_ROUTES.cliente).not.toContain('/ferramentas-pdf')
  })

  it('marca o módulo como visível para internos e bloqueado para cliente', () => {
    expect(can('socio', 'ferramentasPdf', 'view')).toBe(true)
    expect(can('gerente', 'ferramentasPdf', 'view')).toBe(true)
    expect(can('cliente', 'ferramentasPdf', 'view')).toBe(false)
  })
})

describe('Central de Arquivos permissioning', () => {
  it('não exibe Dossiê Aurora como item solto na lateral principal', () => {
    expect(ALLOWED_ROUTES.socio).not.toContain('/dashboard/central-arquivos')
    expect(ALLOWED_ROUTES.gerente).not.toContain('/dashboard/central-arquivos')
    expect(ALLOWED_ROUTES.administrativo).not.toContain('/dashboard/central-arquivos')
    expect(ALLOWED_ROUTES.estagiario).not.toContain('/dashboard/central-arquivos')
    expect(ALLOWED_ROUTES.comercial).not.toContain('/dashboard/central-arquivos')
    expect(ALLOWED_ROUTES.cliente).not.toContain('/dashboard/central-arquivos')
  })

  it('marca o módulo como acessível apenas para sócio e bloqueado para demais perfis', () => {
    expect(can('socio', 'centralArquivos', 'view')).toBe(true)
    expect(can('gerente', 'centralArquivos', 'view')).toBe(false)
    expect(can('administrativo', 'centralArquivos', 'create')).toBe(false)
    expect(can('estagiario', 'centralArquivos', 'view')).toBe(false)
    expect(can('comercial', 'centralArquivos', 'view')).toBe(false)
    expect(can('cliente', 'centralArquivos', 'view')).toBe(false)
  })

  it('permite análise com Aurora apenas para sócio', () => {
    expect(canAnalyzeWithAurora('socio')).toBe(true)
    expect(canAnalyzeWithAurora('gerente')).toBe(false)
    expect(canAnalyzeWithAurora('cliente')).toBe(false)
  })
})

describe('INPI permissioning', () => {
  it('exibe INPI pra todos os perfis internos, mesmo os do módulo processos', () => {
    expect(ALLOWED_ROUTES.socio).toContain('/inpi')
    expect(ALLOWED_ROUTES.gerente).toContain('/inpi')
    expect(ALLOWED_ROUTES.advogado).toContain('/inpi')
    expect(ALLOWED_ROUTES.administrativo).toContain('/inpi')
    expect(ALLOWED_ROUTES.estagiario).toContain('/inpi')
    expect(ALLOWED_ROUTES.cliente).not.toContain('/inpi')
  })

  it('marca o módulo como visível pra todos internos, sem criar/editar pro estagiário', () => {
    expect(can('advogado', 'inpi', 'view')).toBe(true)
    expect(can('advogado', 'inpi', 'create')).toBe(true)
    expect(can('estagiario', 'inpi', 'view')).toBe(true)
    expect(can('estagiario', 'inpi', 'create')).toBe(false)
    expect(can('cliente', 'inpi', 'view')).toBe(false)
  })

  it('KANBAN_ONLY_MODE: /inpi é isento por rota — todo mundo vê mesmo restrito ao Kanban', () => {
    // Isenção por ROTA (KANBAN_ONLY_EXTRA_ROUTES), diferente da isenção por
    // papel (KANBAN_ONLY_EXEMPT_ROLES) — pedido da Valéria em 22/09/2026.
    expect(getAllowedRoutes('advogado')).toContain('/inpi')
    expect(getAllowedRoutes('gerente')).toContain('/inpi')
    expect(getAllowedRoutes('administrativo')).toContain('/inpi')
    expect(getAllowedRoutes('estagiario')).toContain('/inpi')
    // Administrativo continua restrito ao Kanban (+ rotas liberadas a todos) — a isenção não abriu geral.
    expect(getAllowedRoutes('administrativo')).not.toContain('/processos')
    expect(getAllowedRoutes('administrativo')).toContain('/kanban')
  })
})

describe('Kanban para todos os perfis internos', () => {
  it.each(['estagiario', 'comercial', 'administrativo', 'advogado', 'gerente', 'socio'] as const)('%s vê e usa o Kanban', (role) => {
    expect(can(role, 'kanban', 'view')).toBe(true)
    expect(can(role, 'kanban', 'create')).toBe(true)
    expect(ALLOWED_ROUTES[role]).toContain('/kanban')
  })

  it('cliente do portal não tem Kanban', () => {
    expect(can('cliente', 'kanban', 'view')).toBe(false)
    expect(ALLOWED_ROUTES.cliente).not.toContain('/kanban')
  })
})

describe('Reuniões PEDV (/reunioes)', () => {
  it.each(['estagiario', 'administrativo', 'advogado', 'gerente', 'socio'] as const)('%s tem /reunioes no menu', (role) => {
    expect(ALLOWED_ROUTES[role]).toContain('/reunioes')
  })
  it('comercial e cliente do portal não têm', () => {
    expect(ALLOWED_ROUTES.comercial).not.toContain('/reunioes')
    expect(ALLOWED_ROUTES.cliente).not.toContain('/reunioes')
  })
})

describe('Consultorias (/consultorias) — aberto a toda a equipe', () => {
  it.each(['estagiario', 'comercial', 'administrativo', 'advogado', 'gerente', 'socio'] as const)('%s tem /consultorias no menu e acessa', (role) => {
    expect(ALLOWED_ROUTES[role]).toContain('/consultorias')
    expect(getAllowedRoutes(role, null)).toContain('/consultorias')
    expect(roleCanAccessRoute(role, '/consultorias')).toBe(true)
    expect(roleCanAccessRoute(role, '/consultorias/abc')).toBe(true)
  })

  it('cliente do portal não tem', () => {
    expect(ALLOWED_ROUTES.cliente).not.toContain('/consultorias')
  })
})

describe('Relatório de horas (/horas)', () => {
  it.each(['estagiario', 'administrativo', 'advogado', 'gerente', 'socio'] as const)('%s tem /horas no menu', (role) => {
    expect(getAllowedRoutes(role, null)).toContain('/horas')
    expect(ALLOWED_ROUTES[role]).toContain('/horas')
  })

  it('cliente do portal e comercial não têm /horas', () => {
    expect(ALLOWED_ROUTES.cliente).not.toContain('/horas')
    expect(ALLOWED_ROUTES.comercial).not.toContain('/horas')
  })
})

describe('estagiário cria processos (decisão de 16/11/2026)', () => {
  it('pode ver, criar e editar processos (edição liberada em 17/11/2026), mas não apagar', () => {
    expect(can('estagiario', 'processos', 'view')).toBe(true)
    expect(can('estagiario', 'processos', 'create')).toBe(true)
    expect(can('estagiario', 'processos', 'edit')).toBe(true)
    expect(can('estagiario', 'processos', 'delete')).toBe(false)
  })
  it('edita clientes, partes e documentos, mas não apaga nem cria cliente', () => {
    expect(can('estagiario', 'clientes', 'edit')).toBe(true)
    expect(can('estagiario', 'clientes', 'create')).toBe(false)
    expect(can('estagiario', 'clientes', 'delete')).toBe(false)
    expect(can('estagiario', 'partes', 'edit')).toBe(true)
    expect(can('estagiario', 'documentos', 'edit')).toBe(true)
    expect(can('estagiario', 'documentos', 'delete')).toBe(false)
  })

  it('comercial continua sem criar processos', () => {
    expect(can('comercial', 'processos', 'create')).toBe(false)
  })
})

