// Textos e tipos da unificação de clientes, usados pelo servidor e pela tela.

/** Quem pode unificar e desfazer. A mesma regra está nas funções do banco. */
export const PAPEIS_UNIFICACAO: ('socio' | 'advogado' | 'gerente' | 'estagiario')[] = ['socio', 'advogado', 'gerente', 'estagiario']

export type Divergencia = { campo: string; fica: unknown; sai: unknown }

export type ResumoCadastro = { id: string; nome: string; cpf_cnpj: string | null; criado_em: string | null }

export type Previa = {
  fica: ResumoCadastro
  sai: ResumoCadastro
  grupo: 'A' | 'B' | 'C' | 'D'
  transferir: Record<string, number>
  ja_tem: Record<string, number>
  preencher: Record<string, unknown>
  divergencias: Divergencia[]
  horas_faturadas: { quantidade: number; valor?: number } // valor só vai para sócio
  bloqueios: string[]
  avisos: string[]
  codigo: string
}

export type ItemHistorico = {
  id: string
  feito_em: string
  por: string
  fica: string
  sai: string
  movidos: Record<string, number>
  desfeito_em: string | null
}

export const ROTULO_TABELA: Record<string, string> = {
  processos: 'Processos', consultorias: 'Consultorias', agenda_time_entries: 'Lançamentos de horas',
  agenda_items: 'Compromissos da agenda', documentos: 'Documentos', financeiro_lancamentos: 'Lançamentos financeiros',
  cobrancas: 'Cobranças', honorarios_contratos: 'Contratos de honorários', honorarios_mensais: 'Honorários mensais',
  honorarios_extras: 'Honorários extras', grade_pagamento_clientes: 'Grade de pagamento', inpi_processos: 'Processos do INPI',
  emails_cliente: 'E-mails', cliente_contatos: 'Contatos', contact_interactions: 'Histórico de contatos', leads: 'Leads',
  crm_socios_oportunidades: 'Oportunidades (CRM)', marketing_oportunidades: 'Oportunidades (Marketing)',
  monitoramento_documentos: 'Monitoramento', portal_acessos: 'Acesso ao portal', portal_acessos_log: 'Registros de acesso ao portal',
  portal_pedidos_acesso: 'Pedidos de acesso ao portal', portal_envios: 'Arquivos enviados pelo portal', clientes: 'Empresas ligadas (dono)',
}

export const ROTULO_CAMPO: Record<string, string> = {
  tipo_pessoa: 'Tipo de pessoa', nome_fantasia: 'Nome fantasia', email: 'E-mail', telefone: 'Telefone', celular: 'Celular',
  cep: 'CEP', endereco: 'Endereço', numero: 'Número', complemento: 'Complemento', bairro: 'Bairro', cidade: 'Cidade', uf: 'UF',
  observacoes: 'Observações', socio_representante: 'Sócio representante', responsavel_id: 'Responsável', cargo: 'Cargo',
  empresa: 'Empresa', tags: 'Etiquetas', data_nascimento: 'Data de nascimento', rg: 'RG', nacionalidade: 'Nacionalidade',
  estado_civil: 'Estado civil', profissao: 'Profissão', dono_id: 'Dono',
}

export function textoValor(v: unknown): string {
  if (v === null || v === undefined || v === '') return '(vazio)'
  if (Array.isArray(v)) return v.join(', ') || '(vazio)'
  if (v === 'juridica') return 'Pessoa jurídica'
  if (v === 'fisica') return 'Pessoa física'
  return String(v)
}

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
