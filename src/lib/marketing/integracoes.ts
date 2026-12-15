// ─────────────────────────────────────────────────────────────────────────────
// Marketing — catálogo das integrações (Fase 3).
//
// Nenhuma plataforma está conectada: conectar exige credenciais da conta de anúncios
// que só os sócios (ou quem administra a conta) podem fornecer, guardadas como variáveis
// de ambiente no servidor, nunca no navegador. Enquanto isso, o preenchimento manual e a
// importação por CSV continuam valendo. O que NÃO foi confirmado fica marcado como tal.
// ─────────────────────────────────────────────────────────────────────────────

export type StatusIntegracao = 'ativa' | 'nao_conectada' | 'nao_verificada'

export type Integracao = {
  id: string
  nome: string
  status: StatusIntegracao
  traria: string
  credenciais: string
  observacao?: string
}

export const INTEGRACOES: Integracao[] = [
  {
    id: 'csv', nome: 'Importação por planilha (CSV)', status: 'ativa',
    traria: 'Gastos por campanha e por dia, a partir de relatório baixado da plataforma.',
    credenciais: 'Nenhuma.',
    observacao: 'Simula antes de gravar, ignora duplicados e nunca transforma célula vazia em zero.',
  },
  {
    id: 'meta', nome: 'Meta Ads (Instagram e Facebook)', status: 'nao_conectada',
    traria: 'Gasto, impressões, alcance, cliques e leads por campanha, automaticamente.',
    credenciais: 'Acesso à conta de anúncios no Gerenciador de Negócios, um app da Meta com permissão de leitura de anúncios e um token de acesso de usuário do sistema.',
  },
  {
    id: 'google_ads', nome: 'Google Ads', status: 'nao_conectada',
    traria: 'Gasto, cliques, impressões e conversões por campanha.',
    credenciais: 'ID da conta (cliente), token de desenvolvedor do Google Ads e autorização OAuth de quem administra a conta.',
  },
  {
    id: 'ga4', nome: 'Google Analytics 4', status: 'nao_conectada',
    traria: 'Visitas, origem do tráfego e conversões do site.',
    credenciais: 'ID da propriedade GA4 e uma conta de serviço com acesso de leitura.',
  },
  {
    id: 'gsc', nome: 'Google Search Console', status: 'nao_conectada',
    traria: 'Buscas orgânicas que levam ao site, impressões e cliques.',
    credenciais: 'Propriedade do site verificada e autorização OAuth de quem a administra.',
  },
  {
    id: 'whatsapp', nome: 'WhatsApp Business (API oficial)', status: 'nao_conectada',
    traria: 'Origem dos contatos que chegam por WhatsApp, para ligar ao funil.',
    credenciais: 'Conta WhatsApp Business verificada na Meta e número habilitado na API oficial.',
    observacao: 'Só a API oficial seria usada. Coletar mensagens por outros meios não é uma opção.',
  },
  {
    id: 'chatgpt_ads', nome: 'Anúncios no ChatGPT (OpenAI)', status: 'nao_verificada',
    traria: 'Gasto e desempenho dos anúncios, se a conta tiver acesso à API.',
    credenciais: 'Conta de anunciante aprovada pela OpenAI e credencial da API de anunciante.',
    observacao: 'A documentação da OpenAI lista uma API de anunciante, mas não foi confirmado se ela está liberada para uma conta no Brasil. Até lá, o cadastro é manual.',
  },
  {
    id: 'linkedin', nome: 'LinkedIn Ads', status: 'nao_conectada',
    traria: 'Gasto e resultados das campanhas no LinkedIn.',
    credenciais: 'Conta de anúncios e aprovação de acesso à API de marketing do LinkedIn.',
  },
]

export const ROTULO_STATUS_INTEGRACAO: Record<StatusIntegracao, string> = {
  ativa: 'Ativa', nao_conectada: 'Não conectada', nao_verificada: 'Disponibilidade não verificada',
}
