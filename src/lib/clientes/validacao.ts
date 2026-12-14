import { onlyDigits, validateCPF, validateEmail } from '@/lib/masks'

export type CampoValidavel = 'nome' | 'cpf_cnpj' | 'email' | 'celular' | 'telefone' | 'cep'

/**
 * Regra do cadastro de cliente: só o NOME é obrigatório (empresas sem e-mail, telefone, CNPJ ou CEP existem).
 * O que for preenchido continua sendo conferido, para não entrar dado errado. Devolve a mensagem de erro, ou null.
 */
export function validarCampoCliente(campo: CampoValidavel, valor: string, tipoPessoa: 'fisica' | 'juridica'): string | null {
  const digitos = onlyDigits(valor)
  switch (campo) {
    case 'nome':
      return valor.trim() ? null : 'Nome é obrigatório'
    case 'cpf_cnpj':
      if (tipoPessoa !== 'fisica' || !digitos) return null
      if (digitos.length < 11) return 'CPF incompleto'
      return validateCPF(valor) ? null : 'CPF inválido'
    case 'email':
      if (!valor.trim()) return null
      return validateEmail(valor) ? null : 'E-mail inválido'
    case 'celular':
    case 'telefone':
      // 8 dígitos = número local sem DDD; menos que isso é número cortado.
      return valor && digitos.length < 8 ? 'Número incompleto' : null
    case 'cep':
      return valor && digitos.length < 8 ? 'CEP incompleto' : null
  }
}
