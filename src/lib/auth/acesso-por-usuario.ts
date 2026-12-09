// ─────────────────────────────────────────────────────────────────────────────
// Acesso ajustado POR USUÁRIO (não por papel).
//
// Usado quando uma pessoa precisa de um acesso diferente do papel dela, sem
// mudar o papel (que é compartilhado com outras pessoas). Mesmo espírito de
// despesas-acesso.ts, mas para o menu/páginas como um todo.
//
//  - liberadoDoModoRestrito: ignora o KANBAN_ONLY_MODE (ver kanban-only-mode.ts)
//    e passa a enxergar tudo o que o papel dela permite.
//  - rotasBloqueadas: prefixos de rota que ela NÃO acessa, mesmo que o papel
//    permita (somem do menu e o proxy redireciona para /dashboard).
//
// Módulo sem dependências: é importado pelo proxy (Edge Runtime), pela
// sidebar (client) e por permissions.ts.
// ─────────────────────────────────────────────────────────────────────────────

import { KANBAN_ONLY_MODE } from '@/lib/kanban-only-mode'

export interface AcessoUsuario {
  liberadoDoModoRestrito: boolean
  rotasBloqueadas: readonly string[]
  /** Rotas que o papel não tem, mas esta pessoa recebe (aparecem no menu e o proxy deixa passar). */
  rotasLiberadas?: readonly string[]
}

// Advogados liberados do modo restrito, a pedido da Valéria em 08/10/2026: tudo do
// papel advogado, exceto Documentos, Monitoramento, IA Jurídica e Painel TV.
// (Comercial, Financeiro, Cobranças, Relatórios, Importar, Automações,
// Integrações, Dashboard TV, Usuários e Configurações já são barrados pelo papel.)
const ADVOGADO_SEM_DOCUMENTOS_MONITORAMENTO_IA_TV: AcessoUsuario = {
  liberadoDoModoRestrito: true,
  rotasBloqueadas: ['/documentos', '/monitoramento', '/ia-juridica', '/tv'],
}

// Tuane: igual aos demais advogados, mais Relatórios (pedido da Valéria em 13/10/2026).
// O quadro financeiro dentro de Relatórios segue só para gerente/sócio (a página decide pelo papel).
const ADVOGADO_COM_RELATORIOS: AcessoUsuario = {
  ...ADVOGADO_SEM_DOCUMENTOS_MONITORAMENTO_IA_TV,
  rotasLiberadas: ['/relatorios'],
}

// Célio (administrativo): continua no modo restrito, mais (13/10/2026) Dashboard, Agenda, Clientes, Processos, Ferramentas PDF e a
// aba Financeiro SÓ com despesas e salários (a página esconde as abas de receita e o banco bloqueia), sem Cobranças.
const CELIO_FINANCEIRO: AcessoUsuario = {
  liberadoDoModoRestrito: false,
  rotasBloqueadas: ['/financeiro/cobrancas'],
  rotasLiberadas: ['/financeiro', '/dashboard', '/agenda', '/clientes', '/processos', '/ferramentas-pdf'],
}

// Luana (administrativo): continua no modo restrito, mais Dashboard, Processos e Clientes (pedido da Valéria em 09/12/2026).
const LUANA_PROCESSOS_CLIENTES: AcessoUsuario = {
  liberadoDoModoRestrito: false,
  rotasBloqueadas: [],
  rotasLiberadas: ['/dashboard', '/processos', '/clientes'],
}

export const ACESSO_POR_USUARIO: Readonly<Record<string, AcessoUsuario>> = {
  '3baf1f52-4950-4a1e-937a-126ce0fa1e34': CELIO_FINANCEIRO, // Célio Costa
  '8edfc145-35ff-4c30-bb86-f968d18d8349': LUANA_PROCESSOS_CLIENTES, // Luana Souza
  '80be07bd-e23a-4ece-aa02-a7cde54bf6c7': ADVOGADO_COM_RELATORIOS, // Tuane Miranda
  '1a5ed586-77e0-4f6f-a652-444056d86b1b': ADVOGADO_SEM_DOCUMENTOS_MONITORAMENTO_IA_TV, // Marcelo Mariano
  'dd154172-ebb2-498a-af49-c56ada33792a': ADVOGADO_SEM_DOCUMENTOS_MONITORAMENTO_IA_TV, // Débora Brito
}

// Pedido da Valéria em 13/10/2026: o que está liberado para a Débora (Dashboard, Clientes,
// Processos, INPI, Agenda, Kanban, Reuniões, Horas, Publicações e Ferramentas PDF) vale para
// TODOS os advogados, para o gerente e para o estagiário — inclusive quem entrar depois.
// Cada papel bloqueia o que a Débora não tem. Administrativo e comercial ficam como estavam.
// (Permissões de dados por papel — ex.: estagiário só lança observação — continuam valendo.)
export const ACESSO_POR_PAPEL: Readonly<Record<string, AcessoUsuario>> = {
  advogado: ADVOGADO_SEM_DOCUMENTOS_MONITORAMENTO_IA_TV,
  gerente: {
    liberadoDoModoRestrito: true,
    rotasBloqueadas: ['/documentos', '/relatorios', '/importar', '/automacoes', '/monitoramento', '/ia-juridica', '/integracoes', '/tv'],
  },
  estagiario: {
    liberadoDoModoRestrito: true,
    rotasBloqueadas: ['/documentos', '/tv'],
  },
}

/**
 * Ajuste pessoal tem prioridade; senão vale o do papel (quando informado). O do papel só existe
 * enquanto o modo restrito (KANBAN_ONLY_MODE) estiver ligado: é ele que libera esses papéis do
 * modo restrito mantendo o escopo da Débora. Desligando o modo, volta a valer a matriz normal.
 */
export function acessoDoUsuario(userId?: string | null, role?: string | null): AcessoUsuario | null {
  return (userId && ACESSO_POR_USUARIO[userId]) || (KANBAN_ONLY_MODE && role && ACESSO_POR_PAPEL[role]) || null
}

export function usuarioLiberadoDoModoRestrito(userId?: string | null, role?: string | null): boolean {
  return acessoDoUsuario(userId, role)?.liberadoDoModoRestrito ?? false
}

export function rotaLiberadaParaUsuario(pathname: string, userId?: string | null, role?: string | null): boolean {
  const acesso = acessoDoUsuario(userId, role)
  return !!acesso?.rotasLiberadas?.some(prefixo => pathname.startsWith(prefixo))
}

export function rotaBloqueadaParaUsuario(pathname: string, userId?: string | null, role?: string | null): boolean {
  const acesso = acessoDoUsuario(userId, role)
  return !!acesso && acesso.rotasBloqueadas.some(prefixo => pathname.startsWith(prefixo))
}

/**
 * Quem enxerga a aba "Meu quadro" (Kanban pessoal por status) na página do Kanban.
 * Em 08/10/2026 ficou só para a Valéria; em 09/12/2026 ela pediu para liberar a todos
 * ("cada profissional com o quadro pessoal igual ao meu"). Vale para qualquer pessoa logada.
 */
export function temMeuQuadro(userId?: string | null): boolean {
  return !!userId
}

/**
 * Quem pode usar o botão "Atualizar do Trello", que sobrescreve com o Trello o que foi mudado só no PEDV
 * (prazo, status, responsável). Só a Valéria, a pedido dela em 07/12/2026, depois de um dia de trabalho apagado.
 */
export const ATUALIZAR_TRELLO_USER_IDS: readonly string[] = [
  'a7eccddf-443a-408d-be21-23a285093fca', // Valéria do Val
]

export function podeAtualizarDoTrello(userId?: string | null): boolean {
  return !!userId && ATUALIZAR_TRELLO_USER_IDS.includes(userId)
}
