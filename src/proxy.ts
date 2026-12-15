import { createServerClient } from '@supabase/ssr'
import { createClient }       from '@supabase/supabase-js'
import { NextResponse, type NextRequest } from 'next/server'
import { logSecurity } from '@/lib/portal/logger'
import { COOKIE_SESSAO, PORTAL_PAPEIS_GESTAO, PREFIXO_API_AUTH_PORTAL } from '@/lib/portal-cliente/constantes'
import { KANBAN_ONLY_MODE } from '@/lib/kanban-only-mode'
import { DESPESAS_EXTRA_USER_IDS } from '@/lib/auth/despesas-acesso'
import { usuarioLiberadoDoModoRestrito, rotaBloqueadaParaUsuario, rotaLiberadaParaUsuario } from '@/lib/auth/acesso-por-usuario'
import { CRM_SOCIOS_PAPEIS, CRM_SOCIOS_ROTA } from '@/lib/crm-socios/constants'
import { MARKETING_PAPEIS, MARKETING_ROTA } from '@/lib/marketing/acesso'

// ── Service client para leitura de profiles no middleware ─────────────────────
//
// O createServerClient (anon key) em Edge Runtime não propaga o JWT ao PostgREST
// corretamente, fazendo auth.uid() retornar NULL nas políticas RLS.
// Isso causa a policy "id = auth.uid()" avaliar para FALSE e suprimir o row.
//
// Solução: usar service_role para o check de profile no proxy.
// É seguro porque:
//   1. user.id já foi validado via Auth API (auth.getUser())
//   2. lemos apenas role+ativo do próprio perfil do usuário
//   3. a chave fica apenas server-side (nunca NEXT_PUBLIC_)
//   4. fail-secure mantido: se profile null → redirect (orphan real ou indisponível)
//
// Singleton reutilizado entre requests no mesmo Edge instance.
let _serviceClient: ReturnType<typeof createClient> | null = null

function getServiceClient(): ReturnType<typeof createClient> | null {
  if (_serviceClient) return _serviceClient
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) {
    // Fallback seguro: sem service key, usa anon key (pode falhar por RLS em Edge)
    if (process.env.NODE_ENV !== 'test') {
      console.warn('[proxy] SUPABASE_SERVICE_ROLE_KEY não configurado — leitura de profiles via anon (pode falhar)')
    }
    return null
  }
  _serviceClient = createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  return _serviceClient
}

// ── Rotas restritas ───────────────────────────────────────────────────────────
// Deve espelhar RESTRICTED_ROUTES em src/lib/permissions.ts.
// Inlined por compatibilidade com Edge Runtime. Paths mais específicos primeiro.
const RESTRICTED: Array<{ prefix: string; roles: string[] }> = [
  { prefix: '/clientes/acesso-portal',  roles: PORTAL_PAPEIS_GESTAO },
  { prefix: '/aurora-mobile',           roles: ['socio'] },
  { prefix: '/ia-juridica/aurora',     roles: ['socio'] },
  { prefix: '/dashboard/tv',           roles: ['socio'] },
  { prefix: '/financeiro',             roles: ['socio'] },
  { prefix: '/automacoes',             roles: ['gerente', 'socio'] },
  { prefix: '/integracoes/gmail',       roles: ['socio'] },
  { prefix: '/integracoes',            roles: ['gerente', 'socio'] },
  { prefix: '/relatorios',             roles: ['gerente', 'socio'] },
  { prefix: '/comercial',              roles: ['comercial', 'administrativo', 'socio'] },
  { prefix: CRM_SOCIOS_ROTA,           roles: [...CRM_SOCIOS_PAPEIS] }, // CRM Cris e Val
  { prefix: MARKETING_ROTA,            roles: [...MARKETING_PAPEIS] },  // Marketing & Inteligência Comercial
  { prefix: '/monitoramento',          roles: ['advogado', 'gerente', 'socio'] },
  { prefix: '/importar',               roles: ['administrativo', 'gerente', 'socio'] },
  { prefix: '/ia-juridica',            roles: ['advogado', 'gerente', 'socio'] },
  { prefix: '/configuracoes/usuarios', roles: ['socio'] },
  { prefix: '/configuracoes',          roles: ['socio'] },
]

const INTERNAL_PREFIXES = [
  '/dashboard', '/clientes', '/processos', '/inpi', '/reunioes', '/horas', '/consultorias', '/agenda', '/kanban',
  '/publicacoes', '/documentos', '/financeiro', '/comercial', '/relatorios',
  '/importar', '/automacoes', '/monitoramento', '/ia-juridica',
  '/integracoes', '/configuracoes', '/tv',
  CRM_SOCIOS_ROTA,
  MARKETING_ROTA,
]

// Isenção por ROTA do modo restrito (diferente da isenção por papel logo
// abaixo) — liberada pra todos os papéis mesmo com KANBAN_ONLY_MODE ligado.
// Espelha KANBAN_ONLY_EXTRA_ROUTES em src/lib/permissions.ts.
const KANBAN_ONLY_EXTRA_ROUTES = ['/inpi', '/horas', '/reunioes', '/consultorias']

function routeAllowed(role: string, pathname: string): boolean {
  for (const r of RESTRICTED) {
    if (pathname.startsWith(r.prefix)) return r.roles.includes(role)
  }
  return true
}

// Isenção pontual por USUÁRIO (não por papel): /financeiro/despesas é liberado
// pra pessoas específicas mesmo sem serem 'socio' — ver src/lib/auth/despesas-acesso.ts.
function isRotaDespesasLiberadaPorUsuario(pathname: string, userId: string): boolean {
  return pathname.startsWith('/financeiro/despesas') && DESPESAS_EXTRA_USER_IDS.includes(userId)
}


// ── Portal do Cliente (sessão PRÓPRIA, sem Supabase Auth) ─────────────────────
// O cliente entra com CPF/CNPJ + código e recebe um cookie opaco (COOKIE_SESSAO). Aqui o proxy só confere se o
// cookie EXISTE (filtro barato); quem valida de verdade (hash no banco, expiração, revogação) é o portalGuard()/layout.
// Não toca em Supabase Auth: o cliente nunca tem JWT, e o JWT de staff não abre o portal.
const temCookiePortal = (request: NextRequest) => !!request.cookies.get(COOKIE_SESSAO)?.value

function proxyApiPortal(request: NextRequest, pathname: string): NextResponse {
  // Login (solicitar/verificar/pedido/sair) é público; o resto exige o cookie do portal (401 JSON, não redirect).
  if (pathname.startsWith(PREFIXO_API_AUTH_PORTAL) || temCookiePortal(request)) return NextResponse.next({ request })
  return NextResponse.json({ error: 'Sessão expirada. Entre novamente.' }, { status: 401 })
}

export async function proxy(request: NextRequest) {
  const caminho = request.nextUrl.pathname
  if (caminho.startsWith('/api/portal/')) return proxyApiPortal(request, caminho)

  let supabaseResponse = NextResponse.next({ request })

  // Client anon — usado para auth.getUser() (chama Auth REST API diretamente,
  // não depende de RLS/PostgREST).
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          )
          supabaseResponse = NextResponse.next({ request })
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          )
        },
      },
    }
  )

  // Valida sessão via Auth API (não depende de PostgREST nem de RLS)
  const { data: { user } } = await supabase.auth.getUser()

  const pathname = request.nextUrl.pathname

  // ── Classificação de caminhos ─────────────────────────────────────────────

  const isPortalPath  = pathname.startsWith('/portal')
  const isPortalLogin = pathname === '/portal/login'
  const isAuthPage    = pathname === '/login'
  const isPublicPath  =
    isAuthPage       ||
    isPortalLogin    ||
    pathname.startsWith('/auth') ||
    pathname.startsWith('/reset-password') ||
    pathname.startsWith('/esqueci-senha') ||
    pathname.startsWith('/redefinir-senha') ||
    pathname.startsWith('/nr1-sem-risco') ||
    // Rotinas agendadas da Vercel chegam sem sessão; cada rota se protege sozinha
    // (CRON_SECRET) ou é inofensiva (keepalive). Antes eram redirecionadas ao /login.
    pathname.startsWith('/api/cron') ||
    // Conector MCP do PEDV: o Claude chama com chave pessoal (Bearer), sem sessão; a rota valida a chave.
    pathname === '/api/mcp' ||
    // Login OAuth do conector (claude.ai): metadados, cadastro e tokens são chamados pelo Claude sem sessão; a tela de
    // autorização e a aprovação verificam a sessão por conta própria (e levam ao /login com o caminho completo).
    pathname.startsWith('/.well-known/oauth-') ||
    pathname.startsWith('/api/oauth/') ||
    pathname === '/oauth/authorize' ||
    // Entrada dos cartões da coleta do DJEN (VPS): autenticada por segredo próprio na rota.
    pathname === '/api/ingest/planilha-diaria'

  const isInternalPath = INTERNAL_PREFIXES.some(p => pathname.startsWith(p))
  const isSensitive    = RESTRICTED.some(r => pathname.startsWith(r.prefix))

  // ── 1. Sem sessão ─────────────────────────────────────────────────────────
  // Portal: sem Supabase, o que vale é o cookie próprio (validado de verdade no layout/guard).
  if (!user && isPortalPath && !isPortalLogin && temCookiePortal(request)) {
    return supabaseResponse
  }
  if (!user && !isPublicPath) {
    const url = request.nextUrl.clone()
    url.pathname = isPortalPath ? '/portal/login' : '/login'
    if (pathname !== '/') url.searchParams.set('next', pathname)
    return NextResponse.redirect(url)
  }

  // ── 2. Autenticado tentando acessar /login do escritório ─────────────────
  if (user && isAuthPage) {
    const url = request.nextUrl.clone()
    url.pathname = '/dashboard'
    return NextResponse.redirect(url)
  }

  // ── 3. Verificações por papel ─────────────────────────────────────────────
  if (user && (isInternalPath || isSensitive || isPortalPath)) {

    // Busca profile usando service role (bypassa RLS — necessário em Edge Runtime
    // porque o client anon não propaga o JWT ao PostgREST neste contexto).
    // Fallback para anon se service key não estiver configurada.
    const client = getServiceClient() ?? supabase
    const { data: profile, error: profileError } = await client
      .from('profiles')
      .select('role, ativo')
      .eq('id', user.id)
      .maybeSingle()

    // Log de erro silencioso da query (apenas em caso de falha real)
    if (profileError) {
      console.error('[proxy] Erro na query de profiles:', {
        userId: user.id,
        code:   profileError.code,
        msg:    profileError.message,
        path:   pathname,
      })
    }

    const role  = profile?.role as string | undefined
    const ativo = profile?.ativo

    // 3-orphan. Sessão órfã: usuário autenticado sem profile válido no banco.
    // Fail-secure: bloqueia acesso sem profile. O portal não conta aqui: a sessão
    // dele é o cookie próprio, e um resto de sessão Supabase não diz nada sobre o cliente.
    if (!profile && isInternalPath) {
      const url = request.nextUrl.clone()
      url.pathname = '/login'
      url.searchParams.set('erro', 'sessao-invalida')
      logSecurity({
        type:     'orphan_session',
        endpoint: pathname,
        userId:   user.id,
        detail:   profileError ? `query_error:${profileError.code}` : 'no_profile',
      })
      return NextResponse.redirect(url)
    }

    // 3a-restrito. Modo restrito temporário: só sócio acessa além do Kanban.
    // Vem antes das checagens abaixo porque cobre TODAS as rotas internas,
    // não só as listadas em RESTRICTED (ex.: /processos, /clientes, /agenda,
    // hoje sem gate nenhum) — ver KANBAN_ONLY_MODE acima.
    // 'comercial' isento (hoje só a Luciana) — espelha KANBAN_ONLY_EXEMPT_ROLES
    // em src/lib/permissions.ts.
    if (
      KANBAN_ONLY_MODE &&
      role && role !== 'socio' && role !== 'cliente' && role !== 'comercial' &&
      isInternalPath && !pathname.startsWith('/kanban') &&
      !KANBAN_ONLY_EXTRA_ROUTES.some(r => pathname.startsWith(r)) &&
      !isRotaDespesasLiberadaPorUsuario(pathname, user.id) &&
      !usuarioLiberadoDoModoRestrito(user.id, role) &&
      !rotaLiberadaParaUsuario(pathname, user.id, role)
    ) {
      const url = request.nextUrl.clone()
      url.pathname = '/kanban'
      return NextResponse.redirect(url)
    }

    // 3a-usuario. Rotas bloqueadas só para esta pessoa (ver acesso-por-usuario.ts).
    if (isInternalPath && rotaBloqueadaParaUsuario(pathname, user.id, role)) {
      const url = request.nextUrl.clone()
      url.pathname = '/dashboard'
      return NextResponse.redirect(url)
    }

    // 3a. Role 'cliente' bloqueado de rotas internas → /portal
    if (role === 'cliente' && isInternalPath) {
      const url = request.nextUrl.clone()
      url.pathname = '/portal'
      return NextResponse.redirect(url)
    }

    // 3b/3c. Staff (sessão Supabase com papel interno) tentando acessar /portal → dashboard.
    // Staff não entra no portal como cliente. (O login do portal continua aberto: é página pública.)
    // Exceção: com o cookie do portal presente passa, para a "Ver como cliente" do sócio (prévia de 30 min).
    // O cookie só é aceito se o layout/portalGuard o validar no banco; o JWT de staff continua sem abrir o portal.
    if (role && role !== 'cliente' && isPortalPath && !isPortalLogin && !temCookiePortal(request)) {
      const url = request.nextUrl.clone()
      url.pathname = '/dashboard'
      return NextResponse.redirect(url)
    }

    // 3b'. Resto de sessão Supabase sem papel interno (sem profile ou papel legado 'cliente') em /portal:
    // não vale como sessão do portal. Sem cookie próprio → login; com cookie → passa (o layout valida).
    if (isPortalPath && !isPortalLogin) {
      if (temCookiePortal(request)) return supabaseResponse
      const url = request.nextUrl.clone()
      url.pathname = '/portal/login'
      url.searchParams.set('next', pathname)
      return NextResponse.redirect(url)
    }

    // 3d. Rotas restritas: verifica papel e conta ativa
    if (isSensitive && role !== 'cliente') {
      if (!role || !ativo || (!routeAllowed(role, pathname) && !isRotaDespesasLiberadaPorUsuario(pathname, user.id) && !rotaLiberadaParaUsuario(pathname, user.id, role))) {
        const url = request.nextUrl.clone()
        url.pathname = '/dashboard'
        return NextResponse.redirect(url)
      }
    }
  }

  return supabaseResponse
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon\\.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)',
  ],
}
